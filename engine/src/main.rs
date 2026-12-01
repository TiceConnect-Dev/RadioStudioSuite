mod agent;
mod encoder;

use anyhow::{anyhow, bail, ensure, Context, Result};
use gst::prelude::*;
use gstreamer as gst;
use serde::Deserialize;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{sync_channel, SyncSender};
use std::time::{Duration, Instant};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Job {
    deck_a: PathBuf,
    deck_b: Option<PathBuf>,
    cue: Option<PathBuf>,
    program: Output,
    headphones: Option<Output>,
    crossfade: Option<Crossfade>,
}

#[derive(Deserialize, PartialEq)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
enum Output {
    System,
    Wave { path: PathBuf },
    Device { name: String },
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Crossfade {
    start_ms: u64,
    duration_ms: u64,
}

struct Devices(gst::DeviceMonitor);

impl Devices {
    fn open() -> Result<Self> {
        let monitor = gst::DeviceMonitor::new();
        monitor.add_filter(Some("Audio/Sink"), None);
        monitor.start()?;
        Ok(Self(monitor))
    }

    fn sink(&self, name: &str) -> Result<gst::Element> {
        let devices = self.0.devices();
        let mut matches = devices
            .iter()
            .filter(|device| device.display_name() == name);
        let device = matches
            .next()
            .with_context(|| format!("Sortie introuvable : {name}"))?;
        ensure!(matches.next().is_none(), "Nom de sortie ambigu : {name}");
        Ok(device.create_element(None)?)
    }
}

impl Drop for Devices {
    fn drop(&mut self) {
        self.0.stop();
    }
}

struct Playback {
    player: gst::Element,
    bus: gst::Bus,
    ended: bool,
}

impl Playback {
    fn new(path: &Path, channel: &str, gain: f64) -> Result<Self> {
        ensure!(
            path.is_file(),
            "Fichier audio introuvable : {}",
            path.display()
        );
        let uri = gst::glib::filename_to_uri(path.canonicalize()?, None)?;
        let sink = gst::parse::bin_from_description(
            &format!("audioconvert ! audioresample ! audio/x-raw,rate=48000,channels=2 ! interaudiosink channel={channel}"),
            true,
        )?;
        let player = gst::ElementFactory::make("playbin")
            .property("uri", uri.as_str())
            .property("audio-sink", &sink)
            .property("volume", gain)
            .build()?;
        // Disable video, text and visualization for recordings containing artwork or video.
        gst::glib::FlagsClass::with_type(player.property_value("flags").type_())
            .context("Propriété flags de playbin indisponible")?
            .builder()
            .set_by_nick("audio")
            .set_by_nick("soft-volume")
            .build()
            .map(|flags| player.set_property_from_value("flags", &flags))
            .context("Impossible de configurer playbin en lecture audio")?;
        let bus = player.bus().context("Bus de lecture absent")?;
        Ok(Self {
            player,
            bus,
            ended: false,
        })
    }

    fn play(&self) -> Result<()> {
        self.player.set_state(gst::State::Playing)?;
        Ok(())
    }

    fn update(&mut self) -> Result<()> {
        while let Some(message) = self.bus.pop() {
            match message.view() {
                gst::MessageView::Error(error) => bail!("Lecture : {}", error.error()),
                gst::MessageView::Eos(..) => self.ended = true,
                _ => {}
            }
        }
        Ok(())
    }
}

impl Drop for Playback {
    fn drop(&mut self) {
        let _ = self.player.set_state(gst::State::Null);
    }
}

struct Mix {
    pipeline: gst::Pipeline,
    bus: gst::Bus,
}

impl Mix {
    fn new(channels: &[&str], output: &Output, devices: Option<&Devices>) -> Result<Self> {
        Self::with_feed(channels, output, devices, None)
    }

    fn with_feed(
        channels: &[&str],
        output: &Output,
        devices: Option<&Devices>,
        feed: Option<&str>,
    ) -> Result<Self> {
        let mut description = "audiomixer name=mixer ! audioconvert ! audioresample ! audio/x-raw,format=S16LE,rate=48000,channels=2 ! level name=meter interval=200000000".to_string();
        if let Some(channel) = feed {
            description.push_str(&format!(" ! tee name=feed feed. ! queue leaky=downstream max-size-buffers=12 ! interaudiosink channel={channel} sync=false async=false feed."));
        }
        description.push_str(" ! queue name=tail");
        for channel in channels {
            description.push_str(&format!(
                " interaudiosrc channel={channel} ! audioconvert ! audioresample ! audio/x-raw,rate=48000,channels=2 ! queue ! mixer."
            ));
        }
        let pipeline = gst::parse::launch(&description)?
            .downcast::<gst::Pipeline>()
            .map_err(|_| anyhow!("Impossible de construire le mixeur"))?;
        let tail = pipeline
            .by_name("tail")
            .context("Sortie du mixeur absente")?;
        let sink = match output {
            Output::System => gst::ElementFactory::make("autoaudiosink").build()?,
            Output::Device { name } => devices
                .context("Inventaire audio indisponible")?
                .sink(name)?,
            Output::Wave { path } => {
                let encoder = gst::ElementFactory::make("wavenc").build()?;
                let location = path.to_str().context("Chemin de sortie invalide")?;
                std::fs::OpenOptions::new()
                    .write(true)
                    .create_new(true)
                    .open(path)
                    .with_context(|| {
                        format!("Impossible de créer une nouvelle sortie : {location}")
                    })?;
                let file = gst::ElementFactory::make("filesink")
                    .property("location", location)
                    .property("sync", true)
                    .build()?;
                pipeline.add_many([&encoder, &file])?;
                encoder.link(&file)?;
                encoder
            }
        };
        if sink.parent().is_none() {
            pipeline.add(&sink)?;
        }
        tail.link(&sink)?;
        let bus = pipeline.bus().context("Bus du mixeur absent")?;
        let mix = Self { pipeline, bus };
        mix.pipeline.set_state(gst::State::Playing)?;
        Ok(mix)
    }

    fn meters(&self, output: &str, telemetry: &SyncSender<serde_json::Value>) -> Result<()> {
        while let Some(message) = self.bus.pop() {
            match message.view() {
                gst::MessageView::Error(error) => bail!("Sortie {output} : {}", error.error()),
                gst::MessageView::Element(element) => {
                    let Some(data) = element.structure() else {
                        continue;
                    };
                    if data.name() == "level" {
                        // GStreamer exposes a legacy GValueArray for the stereo peak values.
                        let peaks = data.get::<gst::glib::ValueArray>("peak")?;
                        let dbfs: Vec<f64> = peaks
                            .iter()
                            .map(|value| value.get())
                            .collect::<Result<_, _>>()?;
                        let _ = telemetry.try_send(serde_json::json!({
                            "type": "audio.peak", "output": output, "dbfs": dbfs,
                        }));
                    }
                }
                _ => {}
            }
        }
        Ok(())
    }

    fn finish(&self) -> Result<()> {
        ensure!(
            self.pipeline.send_event(gst::event::Eos::new()),
            "Impossible de terminer la sortie"
        );
        let message = self
            .bus
            .timed_pop_filtered(
                gst::ClockTime::from_seconds(5),
                &[gst::MessageType::Eos, gst::MessageType::Error],
            )
            .context("Fin de sortie expirée")?;
        if let gst::MessageView::Error(error) = message.view() {
            bail!("Fin de mixage : {}", error.error());
        }
        Ok(())
    }
}

impl Drop for Mix {
    fn drop(&mut self) {
        let _ = self.pipeline.set_state(gst::State::Null);
    }
}

fn run(job: Job) -> Result<()> {
    ensure!(
        job.cue.is_some() == job.headphones.is_some(),
        "La préécoute exige un fichier et une sortie"
    );
    ensure!(
        job.headphones.as_ref() != Some(&job.program),
        "La préécoute exige une sortie distincte"
    );
    if let Some(fade) = &job.crossfade {
        ensure!(
            job.deck_b.is_some() && fade.duration_ms > 0,
            "Le fondu exige un deuxième lecteur et une durée positive"
        );
    }
    let uses_devices = matches!(job.program, Output::Device { .. })
        || matches!(job.headphones, Some(Output::Device { .. }));
    let devices = uses_devices.then(Devices::open).transpose()?;

    let mut deck_a = Playback::new(&job.deck_a, "deck-a", 0.5)?;
    let mut deck_b = job
        .deck_b
        .as_ref()
        .map(|path| {
            Playback::new(
                path,
                "deck-b",
                if job.crossfade.is_some() { 0.0 } else { 0.5 },
            )
        })
        .transpose()?;
    let mut cue = job
        .cue
        .as_ref()
        .map(|path| Playback::new(path, "cue", 1.0))
        .transpose()?;

    let program = Mix::new(&["deck-a", "deck-b"], &job.program, devices.as_ref())?;
    let headphones = job
        .headphones
        .as_ref()
        .map(|output| Mix::new(&["cue"], output, devices.as_ref()))
        .transpose()?;

    deck_a.play()?;
    if let Some(second) = &deck_b {
        if job.crossfade.is_none() {
            second.play()?;
        }
    }
    if let Some(cue) = &cue {
        cue.play()?;
    }
    // Slow or disconnected meter consumers must never block the audio loop.
    let (telemetry, measurements) = sync_channel(16);
    std::thread::spawn(move || {
        let mut stdout = io::stdout().lock();
        for measurement in measurements {
            if writeln!(stdout, "{measurement}").is_err() {
                break;
            }
        }
    });
    let started = Instant::now();
    let mut fade_started = false;
    loop {
        deck_a.update()?;
        if let Some(second) = &mut deck_b {
            if let Some(fade) = &job.crossfade {
                let elapsed = started.elapsed().as_millis();
                if elapsed >= fade.start_ms.into() || deck_a.ended {
                    if !fade_started {
                        second.play()?;
                        fade_started = true;
                    }
                    let fraction = (elapsed.saturating_sub(fade.start_ms.into()) as f64
                        / fade.duration_ms as f64)
                        .min(1.0);
                    let fraction = if deck_a.ended { 1.0 } else { fraction };
                    deck_a.player.set_property("volume", 0.5 * (1.0 - fraction));
                    second.player.set_property("volume", 0.5 * fraction);
                }
            }
            second.update()?;
        }
        if let Some(cue) = &mut cue {
            cue.update()?;
        }
        program.meters("program", &telemetry)?;
        if let Some(headphones) = &headphones {
            headphones.meters("headphones", &telemetry)?;
        }
        if deck_a.ended
            && deck_b.as_ref().is_none_or(|deck| deck.ended)
            && cue.as_ref().is_none_or(|deck| deck.ended)
        {
            break;
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    // Drain the interaudio buffers before asking the WAV muxers to finalize their headers.
    std::thread::sleep(Duration::from_millis(200));
    program.finish()?;
    if let Some(headphones) = &headphones {
        headphones.finish()?;
    }
    Ok(())
}

fn main() -> Result<()> {
    gst::init()?;
    let path = std::env::args_os().nth(1).context(
        "Usage : ticeconnect-audio <configuration.json|--devices|--agent configuration.json>",
    )?;
    if path == "--devices" {
        for device in Devices::open()?.0.devices() {
            println!("{}", device.display_name());
        }
        return Ok(());
    }
    if path == "--agent" {
        let config = std::env::args_os()
            .nth(2)
            .context("Configuration de l’agent requise")?;
        return agent::run(serde_json::from_slice(&std::fs::read(config)?)?);
    }
    run(serde_json::from_slice(&std::fs::read(path)?)?)
}

use anyhow::{ensure, Context, Result};
use gst::prelude::*;
use gstreamer as gst;
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

pub const CHANNEL: &str = "programme-stream";
const NETWORK_TIMEOUT_MS: u32 = 3_000;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Config {
    pub host: String,
    pub port: u16,
    pub mount: String,
    pub username: String,
    pub name: String,
    pub bitrate: u32,
}

#[derive(Default)]
struct State {
    wanted: bool,
    shutdown: bool,
    state: &'static str,
    error: Option<String>,
    title: Option<String>,
}

pub struct Encoder {
    state: Arc<Mutex<State>>,
    worker: Option<std::thread::JoinHandle<()>>,
}

impl Encoder {
    pub fn new(config: Config) -> Result<Self> {
        ensure!(
            !config.host.is_empty()
                && !config.host.contains(['/', '@', ' ', '\r', '\n'])
                && config.port > 0
                && config.mount.starts_with('/')
                && config.mount.len() > 1
                && !config.mount.contains(['?', '#', ' ', '\r', '\n'])
                && !config.username.is_empty()
                && !config.name.is_empty(),
            "Paramètres Icecast invalides"
        );
        ensure!(
            [64, 80, 96, 112, 128, 160, 192, 224, 256, 320].contains(&config.bitrate),
            "Débit MP3 non pris en charge"
        );
        let password = std::env::var("RADIO_ICECAST_PASSWORD")
            .context("RADIO_ICECAST_PASSWORD est requis pour l’encodeur")?;
        ensure!(!password.is_empty(), "Mot de passe Icecast vide");
        let state = Arc::new(Mutex::new(State {
            state: "idle",
            ..Default::default()
        }));
        let shared = Arc::clone(&state);
        let worker = std::thread::spawn(move || supervise(config, password, shared));
        Ok(Self {
            state,
            worker: Some(worker),
        })
    }

    pub fn set_wanted(&self, wanted: bool) {
        self.state.lock().expect("encoder state").wanted = wanted;
    }

    pub fn set_title(&self, title: Option<&str>) {
        let mut state = self.state.lock().expect("encoder state");
        if state.title.as_deref() != title {
            state.title = title.map(str::to_owned);
        }
    }

    pub fn snapshot(&self) -> Value {
        let state = self.state.lock().expect("encoder state");
        json!({ "state": state.state, "requested": state.wanted, "error": state.error })
    }
}

impl Drop for Encoder {
    fn drop(&mut self) {
        self.state.lock().expect("encoder state").shutdown = true;
        if let Some(worker) = self.worker.take() {
            if worker.join().is_err() {
                eprintln!("Le moteur d’encodage s’est arrêté de manière inattendue.");
            }
        }
    }
}

struct Stream {
    pipeline: gst::Pipeline,
    sink: gst::Element,
}

impl Stream {
    fn open(config: &Config, password: &str) -> Result<Self> {
        let pipeline = gst::parse::launch(
            "interaudiosrc channel=programme-stream ! audioconvert ! audioresample              ! audio/x-raw,rate=44100,channels=2 ! lamemp3enc name=mp3 target=bitrate cbr=true              ! mpegaudioparse ! shout2send name=source",
        )?.downcast::<gst::Pipeline>().map_err(|_| anyhow::anyhow!("Pipeline encodeur invalide"))?;
        let encoder = pipeline
            .by_name("mp3")
            .context("Encodeur MP3 indisponible")?;
        encoder.set_property("bitrate", config.bitrate as i32);
        let sink = pipeline
            .by_name("source")
            .context("Sortie Icecast indisponible")?;
        sink.set_property("ip", &config.host);
        sink.set_property("port", i32::from(config.port));
        sink.set_property("mount", &config.mount);
        sink.set_property("username", &config.username);
        sink.set_property("password", password);
        sink.set_property("streamname", &config.name);
        sink.set_property("public", false);
        sink.set_property("timeout", NETWORK_TIMEOUT_MS);
        let stream = Self { pipeline, sink };
        stream.pipeline.set_state(gst::State::Playing)?;
        Ok(stream)
    }

    fn send_title(&self, station: &str, title: &str) {
        let mut tags = gst::TagList::new();
        let writable = tags.get_mut().expect("new tags");
        writable.add::<gst::tags::Artist>(&station, gst::TagMergeMode::Replace);
        writable.add::<gst::tags::Title>(&title, gst::TagMergeMode::Replace);
        self.sink
            .static_pad("sink")
            .expect("Icecast sink pad")
            .send_event(gst::event::Tag::new(tags));
    }
}

impl Drop for Stream {
    fn drop(&mut self) {
        let _ = self.pipeline.set_state(gst::State::Null);
    }
}

fn supervise(config: Config, password: String, shared: Arc<Mutex<State>>) {
    let mut stream: Option<Stream> = None;
    let mut title_sent: Option<String> = None;
    let mut retry_at = Instant::now();
    loop {
        let (wanted, shutdown, title) = {
            let state = shared.lock().expect("encoder state");
            (state.wanted, state.shutdown, state.title.clone())
        };
        if shutdown {
            return;
        }
        if !wanted {
            stream = None;
            retry_at = Instant::now();
            let mut state = shared.lock().expect("encoder state");
            state.state = "idle";
            state.error = None;
        } else if let Some(current) = &stream {
            let bus = current.pipeline.bus().expect("encoder bus");
            if let Some(message) =
                bus.pop_filtered(&[gst::MessageType::Error, gst::MessageType::Eos])
            {
                let error = match message.view() {
                    gst::MessageView::Error(error) => error.error().to_string(),
                    _ => "Flux Icecast terminé".into(),
                };
                stream = None;
                retry_at = Instant::now() + Duration::from_secs(2);
                let mut state = shared.lock().expect("encoder state");
                state.state = "retrying";
                state.error = Some(error);
            } else if current
                .sink
                .property::<gst::Structure>("stats")
                .get::<u64>("rendered")
                .unwrap_or(0)
                > 0
            {
                {
                    let mut state = shared.lock().expect("encoder state");
                    state.state = "streaming";
                    state.error = None;
                }
                let label = title.as_deref().unwrap_or("Programme local");
                if title_sent.as_deref() != Some(label) {
                    current.send_title(&config.name, label);
                    title_sent = Some(label.to_owned());
                }
            }
        } else if Instant::now() >= retry_at {
            shared.lock().expect("encoder state").state = "connecting";
            match Stream::open(&config, &password) {
                Ok(opened) => {
                    stream = Some(opened);
                    title_sent = None;
                }
                Err(error) => {
                    let mut state = shared.lock().expect("encoder state");
                    state.state = "retrying";
                    state.error = Some(error.to_string());
                    retry_at = Instant::now() + Duration::from_secs(2);
                }
            }
        }
        std::thread::sleep(Duration::from_millis(100));
    }
}

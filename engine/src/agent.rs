use crate::{encoder, Devices, Mix, Output, Playback};
use anyhow::{ensure, Context, Result};
use gstreamer::prelude::*;
use serde::Deserialize;
use serde_json::{json, Map, Value};
use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::mpsc::{sync_channel, Receiver, SyncSender};
use std::time::Duration;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Config {
    port: u16,
    program: Output,
    headphones: Option<Output>,
    fallback: Option<PathBuf>,
    icecast: Option<encoder::Config>,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "snake_case")]
enum Deck {
    A,
    B,
    Cue,
}

impl Deck {
    fn index(self) -> usize {
        match self {
            Self::A => 0,
            Self::B => 1,
            Self::Cue => 2,
        }
    }

    fn max_gain(self) -> f64 {
        match self {
            Self::A | Self::B => DECK_GAIN,
            Self::Cue => 1.0,
        }
    }
}

const DECK_GAIN: f64 = 0.375;
const CART_GAIN: f64 = 0.125;
const CART_CHANNELS: [&str; 2] = ["cart-1", "cart-2"];
const PROGRAM_CHANNELS: [&str; 5] = ["deck-a", "deck-b", "cart-1", "cart-2", "fallback"];
const DECK_CHANNELS: [&str; 3] = ["deck-a", "deck-b", "cue"];

#[derive(Deserialize)]
#[serde(tag = "command", rename_all = "snake_case", deny_unknown_fields)]
enum Command {
    StreamStart,
    StreamStop,
    CartPlay {
        id: String,
        path: PathBuf,
        gain: f64,
    },
    CartStop {
        id: String,
    },
    AutoStart {
        paths: Vec<PathBuf>,
    },
    AutoSkip {
        sequence: u64,
    },
    AutoStop,
    Play {
        deck: Deck,
        path: PathBuf,
    },
    Stop {
        deck: Deck,
    },
    Gain {
        deck: Deck,
        gain: f64,
    },
    Status,
    Shutdown,
}

#[derive(Deserialize)]
struct Request {
    token: String,
    #[serde(flatten)]
    command: Command,
}

struct Pending {
    command: Command,
    reply: SyncSender<Value>,
}

const MAX_REQUEST_BYTES: usize = 262_144;

fn serve(stream: &mut TcpStream, token: &str, inbox: &SyncSender<Pending>) -> Result<bool> {
    stream.set_read_timeout(Some(Duration::from_secs(2)))?;
    stream.set_write_timeout(Some(Duration::from_secs(2)))?;
    let mut line = Vec::new();
    BufReader::new(&mut *stream)
        .take((MAX_REQUEST_BYTES + 1) as u64)
        .read_until(b'\n', &mut line)?;
    ensure!(
        line.len() <= MAX_REQUEST_BYTES && line.ends_with(b"\n"),
        "Requête incomplète ou trop longue"
    );
    let request: Request = serde_json::from_slice(&line).context("Commande JSON invalide")?;
    let presented = request.token.as_bytes();
    ensure!(
        presented.len() == token.len()
            && presented
                .iter()
                .zip(token.bytes())
                .fold(0, |diff, (a, b)| diff | (a ^ b))
                == 0,
        "Accès refusé",
    );
    let shutdown = matches!(request.command, Command::Shutdown);
    let (reply, result) = sync_channel(1);
    inbox.send(Pending {
        command: request.command,
        reply,
    })?;
    let result = result.recv_timeout(Duration::from_secs(15));
    let result = match result {
        Ok(result) => result,
        Err(error) if shutdown => json!({"ok": false, "error": error.to_string()}),
        Err(error) => return Err(error.into()),
    };
    let write = writeln!(stream, "{result}");
    if !shutdown {
        write?;
    }
    Ok(shutdown)
}

fn listen(listener: TcpListener, secret: String, inbox: SyncSender<Pending>) {
    for stream in listener.incoming() {
        let mut stream = match stream {
            Ok(stream) => stream,
            Err(error) => {
                eprintln!("Connexion locale : {error}");
                continue;
            }
        };
        match serve(&mut stream, &secret, &inbox) {
            Ok(true) => break,
            Ok(false) => {}
            Err(error) => {
                let _ = writeln!(
                    stream,
                    "{}",
                    json!({"ok": false, "error": error.to_string()})
                );
            }
        }
    }
}

#[derive(Default)]
struct Slot {
    playback: Option<Playback>,
    path: Option<PathBuf>,
    error: Option<String>,
}

impl Slot {
    fn start(&mut self, path: PathBuf, channel: &str, gain: f64) -> Result<()> {
        let playback = Playback::new(&path, channel, gain)?;
        playback.play()?;
        *self = Self {
            playback: Some(playback),
            path: Some(path),
            error: None,
        };
        Ok(())
    }

    fn update(&mut self) {
        if let Some(player) = &mut self.playback {
            if let Err(error) = player.update() {
                self.error = Some(error.to_string());
                self.playback = None;
            } else if player.ended {
                self.playback = None;
            }
        }
    }

    fn snapshot(&self) -> Value {
        let position = self
            .playback
            .as_ref()
            .and_then(|playback| playback.player.query_position::<gstreamer::ClockTime>());
        let duration = self
            .playback
            .as_ref()
            .and_then(|playback| playback.player.query_duration::<gstreamer::ClockTime>());
        let state = match &self.playback {
            Some(playback) if playback.player.current_state() == gstreamer::State::Playing => {
                "playing"
            }
            Some(_) => "starting",
            None if self.error.is_some() => "error",
            None => "idle",
        };
        json!({
            "state": state,
            "path": self.path,
            "error": self.error,
            "position_ms": position.map(|value| value.mseconds()),
            "duration_ms": duration.map(|value| value.mseconds()),
        })
    }
}

#[derive(Default)]
struct Automation {
    state: AutoState,
    queue: VecDeque<PathBuf>,
    current: Option<usize>,
    sequence: u64,
    next_deck: usize,
    skipped: usize,
    last_error: Option<String>,
}

#[derive(Default, PartialEq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
enum AutoState {
    #[default]
    Idle,
    Running,
    Completed,
    Stopped,
}

impl Automation {
    fn snapshot(&self) -> Value {
        json!({
            "state": self.state,
            "remaining": self.queue.len(),
            "deck": self.current.map(|current| if current == 0 { "a" } else { "b" }),
            "sequence": self.current.map(|_| self.sequence),
            "next": self.queue.front(),
            "skipped": self.skipped,
            "last_error": self.last_error,
        })
    }

    fn failure(&mut self, path: &std::path::Path, error: &str) {
        self.skipped += 1;
        self.last_error = Some(format!("{} : {error}", path.display()));
    }
}

#[derive(Default)]
struct Cart {
    id: String,
    slot: Slot,
}

struct Agent {
    program: Mix,
    encoder: Option<encoder::Encoder>,
    headphones: Option<Mix>,
    slots: [Slot; 3],
    carts: [Cart; 2],
    automation: Automation,
    levels: Map<String, Value>,
    fallback_path: Option<PathBuf>,
    fallback: Slot,
    headphones_error: Option<String>,
}

impl Agent {
    fn execute(&mut self, command: Command) -> Result<Value> {
        match command {
            Command::Status => {
                return Ok(json!({
                    "ok": true,
                    "decks": {
                        "a": self.slots[0].snapshot(),
                        "b": self.slots[1].snapshot(),
                        "cue": self.slots[2].snapshot(),
                    },
                    "levels": self.levels,
                    "encoder": self.encoder.as_ref().map(encoder::Encoder::snapshot),
                    "automation": self.automation.snapshot(),
                    "carts": self.carts.iter().filter(|cart| !cart.id.is_empty())
                        .map(|cart| (cart.id.clone(), cart.slot.snapshot())).collect::<Map<_, _>>(),
                    "cue_available": self.headphones.is_some(),
                    "headphones_error": self.headphones_error,
                    "fallback": self.fallback_path.as_ref().map(|_| self.fallback.snapshot()),
                }))
            }
            Command::StreamStart | Command::StreamStop => {
                self.encoder
                    .as_ref()
                    .context("Encodeur Icecast non configuré")?
                    .set_wanted(matches!(command, Command::StreamStart));
            }
            Command::CartPlay { id, path, gain } => {
                ensure!(
                    !id.is_empty()
                        && id.len() <= 64
                        && id
                            .bytes()
                            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-'),
                    "Identifiant de cartouche invalide"
                );
                ensure!((0.0..=1.0).contains(&gain), "Gain hors plage");
                ensure!(
                    !self
                        .carts
                        .iter()
                        .any(|cart| cart.id == id && cart.slot.playback.is_some()),
                    "La cartouche joue déjà"
                );
                let index = self
                    .carts
                    .iter()
                    .position(|cart| cart.id == id)
                    .or_else(|| {
                        self.carts
                            .iter()
                            .position(|cart| cart.slot.playback.is_none())
                    })
                    .context("Les deux lecteurs de cartouches sont occupés")?;
                self.carts[index]
                    .slot
                    .start(path, CART_CHANNELS[index], gain * CART_GAIN)?;
                self.carts[index].id = id;
            }
            Command::CartStop { id } => {
                let cart = self
                    .carts
                    .iter_mut()
                    .find(|cart| cart.id == id)
                    .context("Cartouche inactive")?;
                *cart = Cart::default();
            }
            Command::AutoStart { paths } => {
                ensure!(
                    (1..=500).contains(&paths.len()),
                    "Le conducteur doit contenir de 1 à 500 titres"
                );
                ensure!(
                    paths.iter().all(|path| !path.as_os_str().is_empty()),
                    "Chemin audio vide"
                );
                ensure!(
                    self.automation.state != AutoState::Running
                        && self.slots[..2].iter().all(|slot| slot.playback.is_none()),
                    "Les deux lecteurs programme doivent être libres"
                );
                self.automation = Automation {
                    state: AutoState::Running,
                    queue: paths.into(),
                    sequence: self.automation.sequence,
                    ..Default::default()
                };
            }
            Command::AutoSkip { sequence } => {
                ensure!(
                    self.automation.state == AutoState::Running,
                    "Diffusion automatique inactive"
                );
                ensure!(
                    sequence == self.automation.sequence,
                    "Le titre automatique a changé"
                );
                let current = self
                    .automation
                    .current
                    .take()
                    .context("Aucun titre automatique en cours")?;
                self.slots[current] = Slot::default();
                self.automation.next_deck = 1 - current;
            }
            Command::AutoStop => {
                ensure!(
                    self.automation.state == AutoState::Running,
                    "Diffusion automatique inactive"
                );
                self.automation.queue.clear();
                self.automation.current = None;
                self.automation.state = AutoState::Stopped;
            }
            Command::Play { deck, path } => {
                self.ensure_manual_deck(deck)?;
                ensure!(
                    !matches!(deck, Deck::Cue) || self.headphones.is_some(),
                    "Sortie de préécoute indisponible"
                );
                let index = deck.index();
                ensure!(
                    self.slots[index].playback.is_none(),
                    "Le lecteur est déjà occupé"
                );
                self.slots[index].start(path, DECK_CHANNELS[index], deck.max_gain())?;
            }
            Command::Stop { deck } => {
                self.ensure_manual_deck(deck)?;
                self.slots[deck.index()] = Slot::default();
            }
            Command::Gain { deck, gain } => {
                ensure!((0.0..=1.0).contains(&gain), "Gain hors plage");
                let playback = self.slots[deck.index()]
                    .playback
                    .as_ref()
                    .context("Lecteur arrêté")?;
                playback
                    .player
                    .set_property("volume", gain * deck.max_gain());
            }
            Command::Shutdown => {
                for slot in &mut self.slots {
                    *slot = Slot::default();
                }
                self.fallback = Slot::default();
                self.encoder.take();
                self.carts = Default::default();
            }
        }
        Ok(json!({"ok": true}))
    }

    fn ensure_manual_deck(&self, deck: Deck) -> Result<()> {
        ensure!(
            matches!(deck, Deck::Cue) || self.automation.state != AutoState::Running,
            "Les lecteurs programme sont pilotés par le conducteur automatique"
        );
        Ok(())
    }

    fn update_automation(&mut self) {
        let automation = &mut self.automation;
        if automation.state != AutoState::Running {
            return;
        }
        if let Some(current) = automation.current {
            let slot = &self.slots[current];
            if slot.playback.is_some() {
                return;
            }
            if let (Some(path), Some(error)) = (&slot.path, &slot.error) {
                automation.failure(path, error);
            } else {
                automation.next_deck = 1 - current;
            }
            automation.current = None;
        }
        let Some(path) = automation.queue.pop_front() else {
            automation.state = AutoState::Completed;
            return;
        };
        let index = automation.next_deck;
        match self.slots[index].start(path.clone(), DECK_CHANNELS[index], DECK_GAIN) {
            Ok(()) => {
                automation.sequence += 1;
                automation.current = Some(index);
            }
            Err(error) => automation.failure(&path, &error.to_string()),
        }
    }

    fn update_fallback(&mut self) {
        let Some(path) = &self.fallback_path else {
            return;
        };
        let playing = self.slots[..2].iter().any(|slot| {
            slot.playback.as_ref().is_some_and(|playback| {
                playback.player.current_state() == gstreamer::State::Playing
            })
        });
        if playing {
            self.fallback.playback = None;
            return;
        }
        self.fallback.update();
        if self.fallback.playback.is_none() && self.fallback.error.is_none() {
            if let Err(error) = self.fallback.start(path.clone(), "fallback", DECK_GAIN) {
                self.fallback.error = Some(error.to_string());
            }
        }
    }

    fn run(&mut self, inbox: Receiver<Pending>) -> Result<SyncSender<Value>> {
        let (telemetry, measurements) = sync_channel(16);
        loop {
            self.program.meters("program", &telemetry)?;
            if let Some(headphones) = &self.headphones {
                if let Err(error) = headphones.meters("headphones", &telemetry) {
                    self.slots[2] = Slot::default();
                    self.headphones_error = Some(error.to_string());
                    self.headphones = None;
                    self.levels.remove("headphones");
                }
            }
            for measurement in measurements.try_iter() {
                if let Some(output) = measurement["output"].as_str() {
                    if output != "headphones" || self.headphones.is_some() {
                        self.levels
                            .insert(output.into(), measurement["dbfs"].clone());
                    }
                }
            }
            for slot in &mut self.slots {
                slot.update();
            }
            for cart in &mut self.carts {
                cart.slot.update();
            }
            self.update_automation();
            self.update_fallback();
            if let Some(encoder) = &self.encoder {
                let preferred = self.automation.current.unwrap_or(0);
                let title = [
                    &self.slots[preferred],
                    &self.slots[1 - preferred],
                    &self.fallback,
                ]
                .iter()
                .find(|slot| {
                    slot.playback.as_ref().is_some_and(|deck| {
                        deck.player.current_state() == gstreamer::State::Playing
                    })
                })
                .and_then(|slot| slot.path.as_deref())
                .and_then(std::path::Path::file_stem)
                .and_then(std::ffi::OsStr::to_str);
                encoder.set_title(title);
            }
            match inbox.recv_timeout(Duration::from_millis(10)) {
                Ok(request) => {
                    let shutdown = matches!(request.command, Command::Shutdown);
                    let result = self
                        .execute(request.command)
                        .unwrap_or_else(|error| json!({"ok": false, "error": error.to_string()}));
                    if shutdown {
                        return Ok(request.reply);
                    }
                    let _ = request.reply.send(result);
                }
                Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
                Err(error) => return Err(error.into()),
            }
        }
    }
}

pub fn run(config: Config) -> Result<()> {
    let secret = std::env::var("RADIO_AGENT_TOKEN").context("RADIO_AGENT_TOKEN est requis")?;
    ensure!(
        (32..=256).contains(&secret.len()),
        "Le jeton doit contenir entre 32 et 256 octets"
    );
    ensure!(
        config.headphones.as_ref() != Some(&config.program),
        "La préécoute exige une sortie distincte"
    );
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, config.port))?;
    let uses_devices = matches!(config.program, Output::Device { .. })
        || matches!(config.headphones, Some(Output::Device { .. }));
    let devices = uses_devices.then(Devices::open).transpose()?;

    let program_channels = if config.fallback.is_some() {
        &PROGRAM_CHANNELS[..]
    } else {
        &PROGRAM_CHANNELS[..4]
    };
    let encoder = config.icecast.map(encoder::Encoder::new).transpose()?;
    let mut agent = Agent {
        program: Mix::with_feed(
            program_channels,
            &config.program,
            devices.as_ref(),
            encoder.as_ref().map(|_| encoder::CHANNEL),
        )?,
        encoder,
        headphones: config
            .headphones
            .as_ref()
            .map(|output| Mix::new(&DECK_CHANNELS[2..], output, devices.as_ref()))
            .transpose()?,
        slots: Default::default(),
        carts: Default::default(),
        automation: Automation::default(),
        levels: Map::new(),
        fallback_path: config.fallback,
        fallback: Slot::default(),
        headphones_error: None,
    };
    println!(
        "{}",
        json!({"type": "agent.ready", "port": listener.local_addr()?.port()})
    );
    let (sender, inbox) = sync_channel(1);
    let server = std::thread::spawn(move || listen(listener, secret, sender));
    let reply = agent.run(inbox)?;
    let result = agent.program.finish().and_then(|_| {
        agent
            .headphones
            .as_ref()
            .map(Mix::finish)
            .transpose()
            .map(|_| ())
    });
    let _ = reply.send(match &result {
        Ok(()) => json!({"ok": true}),
        Err(error) => json!({"ok": false, "error": error.to_string()}),
    });
    server
        .join()
        .map_err(|_| anyhow::anyhow!("Le serveur local s’est arrêté de manière inattendue"))?;
    result
}

#!/usr/bin/env python3
"""Original stereo system-sound synthesis for Winly.

Every sound is generated from code with layered FM/AFM bells, electric-piano
tones, warm or airy pads, filtered air, sparkles and a short FFT convolution
reverb. Win10 and Win11 variants are distinct arrangements for each event.
The textures are inspired by modern desktop sound design, but no sample or
melody from Microsoft's proprietary sound files is copied.
"""
from __future__ import annotations

import json
import math
import pathlib
import wave

import numpy as np

SR = 48000
TAU = 2 * math.pi


def midi(note: int) -> float:
    return 440.0 * (2.0 ** ((note - 69) / 12.0))


def pan_gains(pan: float) -> tuple[float, float]:
    pan = max(-1.0, min(1.0, pan))
    angle = (pan + 1.0) * math.pi / 4.0
    return math.cos(angle), math.sin(angle)


def glass(freq: float, dur: float, amp: float = 1.0, pan: float = 0.0, bright: float = 1.0, shimmer: float = 0.45) -> np.ndarray:
    """Bright, airy FM/inharmonic bell with a wide stereo image."""
    n = max(16, int(dur * SR))
    t = np.arange(n, dtype=np.float64) / SR
    tail_fade = np.clip((dur - t) / max(0.04, min(0.16, dur * 0.2)), 0.0, 1.0)

    def voice(f: float, phase: float, detune_phase: float) -> np.ndarray:
        w = TAU * f * t
        idx = (1.9 * bright) * np.exp(-t / 0.15) + 0.12
        carrier = np.sin(w + phase + idx * np.sin(3.507 * w + 0.35 + detune_phase))
        body = 0.42 * np.sin(2.004 * w + phase * 0.7) * np.exp(-t / max(0.08, dur * 0.32))
        air = (
            0.2 * bright * np.sin(4.08 * w + 0.3) * np.exp(-t / max(0.05, dur * 0.17))
            + 0.11 * bright * np.sin(6.31 * w + 0.9) * np.exp(-t / max(0.03, dur * 0.09))
        )
        env = (1.0 - np.exp(-t / 0.007)) * np.exp(-t / max(0.1, dur * 0.34)) * tail_fade
        shimmer_env = 1.0 + 0.22 * shimmer * np.sin(TAU * 5.2 * t + phase + detune_phase) * np.exp(-t / max(0.1, dur * 0.28))
        return (0.76 * carrier + body + air) * env * shimmer_env

    left = 0.7 * voice(freq * 0.9985, 0.0, 0.0) + 0.3 * voice(freq * 1.0032, 0.5, 0.2)
    right = 0.7 * voice(freq * 1.0018, 0.8, 0.3) + 0.3 * voice(freq * 0.9971, 1.7, 0.7)
    gl, gr = pan_gains(pan)
    return np.stack([left * gl, right * gr], axis=1) * amp


def warm_bell(freq: float, dur: float, amp: float = 1.0, pan: float = 0.0, bright: float = 0.6, soft: bool = False) -> np.ndarray:
    """Warm DX-style electric piano / tubular bell used for Win10."""
    n = max(16, int(dur * SR))
    t = np.arange(n, dtype=np.float64) / SR
    tail_fade = np.clip((dur - t) / max(0.04, min(0.14, dur * 0.2)), 0.0, 1.0)

    def voice(f: float, phase: float) -> np.ndarray:
        w = TAU * f * t + phase
        idx = (1.05 * bright) * np.exp(-t / 0.22) + 0.08
        body = 0.62 * np.sin(w + idx * np.sin(2.0 * w + 0.1)) + 0.34 * np.sin(w)
        tine = 0.13 * bright * np.sin(7.03 * w + 0.4) * np.exp(-t / 0.035)
        warm = 0.12 * np.sin(3.01 * w + 0.5) * np.exp(-t / 0.42)
        attack = 1.0 - np.exp(-t / (0.014 if soft else 0.0055))
        env = attack * np.exp(-t / max(0.1, dur * 0.35)) * tail_fade
        return (body + tine + warm) * env

    left = 0.72 * voice(freq * 0.9988, 0.0) + 0.28 * voice(freq * 1.003, 0.6)
    right = 0.72 * voice(freq * 1.0014, 0.45) + 0.28 * voice(freq * 0.997, 1.4)
    gl, gr = pan_gains(pan)
    return np.stack([left * gl, right * gr], axis=1) * amp


def marimba(freq: float, dur: float, amp: float = 1.0, pan: float = 0.0, bright: float = 0.7) -> np.ndarray:
    """Soft mallet tone with a woody transient."""
    n = max(16, int(dur * SR))
    t = np.arange(n, dtype=np.float64) / SR
    w = TAU * freq * t
    env = (1.0 - np.exp(-t / 0.003)) * np.exp(-t / max(0.07, dur * 0.24))
    tail = np.clip((dur - t) / max(0.03, min(0.1, dur * 0.2)), 0.0, 1.0)
    body = np.sin(w) + 0.34 * np.sin(1.996 * w + 0.3) * np.exp(-t / 0.12) + 0.16 * bright * np.sin(4.02 * w) * np.exp(-t / 0.055)
    rng = np.random.default_rng(int(freq * 10) % 100000)
    mallet = 0.08 * rng.standard_normal(n) * np.exp(-t / 0.006)
    mono = (body + mallet) * env * tail
    gl, gr = pan_gains(pan)
    return np.stack([mono * gl, mono * gr], axis=1) * amp


def pad(freq: float, dur: float, amp: float = 0.08, attack: float = 0.25, release: float = 0.9, bright: float = 0.55, pan: float = 0.0) -> np.ndarray:
    """Slow detuned additive pad with a gentle chorus-like stereo field."""
    n = max(16, int(dur * SR))
    t = np.arange(n, dtype=np.float64) / SR
    env_attack = np.sin(np.clip(t / max(0.02, attack), 0.0, 1.0) * math.pi / 2.0) ** 2
    env_release = np.cos(np.clip((t - (dur - max(0.05, release))) / max(0.05, release), 0.0, 1.0) * math.pi / 2.0) ** 2
    env = env_attack * env_release

    def voice(f: float, phase: float, detune: float) -> np.ndarray:
        w = TAU * f * (1.0 + detune) * t + phase + 0.18 * np.sin(TAU * 0.21 * t + phase)
        return (
            np.sin(w)
            + 0.38 * bright * np.sin(2.0 * w + 0.4)
            + 0.2 * bright * np.sin(3.0 * w + 1.1)
            + 0.1 * bright * np.sin(4.0 * w + 0.2)
            + 0.05 * bright * np.sin(5.0 * w + 0.7)
        )

    left = voice(freq, 0.0, -0.004) + 0.55 * voice(freq, 1.3, 0.006) + 0.32 * voice(freq * 1.004, 2.2, -0.007)
    right = voice(freq, 0.45, 0.0035) + 0.55 * voice(freq, 2.0, -0.0055) + 0.32 * voice(freq * 0.996, 0.9, 0.008)
    gl, gr = pan_gains(pan)
    return np.stack([left * env * gl, right * env * gr], axis=1) * amp * 0.36


def filtered_noise(dur: float, low: float, high: float, seed: int, amp: float = 0.05, attack: float = 0.08, release: float = 0.3, pan: float = 0.0) -> np.ndarray:
    """Band-limited stereo air with a smooth envelope."""
    n = max(16, int(dur * SR))
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(seed)
    freqs = np.fft.rfftfreq(n, 1.0 / SR)
    lo = 1.0 / (1.0 + np.exp(-(freqs - low) / max(20.0, low * 0.08)))
    hi = 1.0 / (1.0 + np.exp((freqs - high) / max(40.0, high * 0.08)))
    mask = lo * hi
    channels = []
    for _ in range(2):
        noise = rng.standard_normal(n)
        spec = np.fft.rfft(noise) * mask
        filtered = np.fft.irfft(spec, n)
        channels.append(filtered)
    stereo = np.stack(channels, axis=1)
    rms = np.sqrt(np.mean(stereo**2)) + 1e-9
    stereo = stereo / rms
    env = (1.0 - np.exp(-t / max(0.01, attack))) * np.exp(-t / max(0.05, release)) * np.clip((dur - t) / 0.08, 0.0, 1.0)
    gl, gr = pan_gains(pan)
    return stereo * env[:, None] * np.array([gl, gr]) * amp


def thump(freq: float = 140.0, dur: float = 0.16, amp: float = 0.2, pan: float = 0.0, end_ratio: float = 0.52) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    freq_curve = freq * (1.0 + (end_ratio - 1.0) * (t / dur))
    phase = TAU * np.cumsum(freq_curve) / SR
    env = (1.0 - np.exp(-t / 0.002)) * np.exp(-t / (dur * 0.28)) * np.clip((dur - t) / 0.02, 0.0, 1.0)
    mono = np.sin(phase) * env * amp
    gl, gr = pan_gains(pan)
    return np.stack([mono * gl, mono * gr], axis=1)


def tick(dur: float = 0.06, amp: float = 0.12, seed: int = 7, pan: float = 0.0, low: float = 1200.0, high: float = 6000.0) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    rng = np.random.default_rng(seed)
    noise = rng.standard_normal(n)
    freqs = np.fft.rfftfreq(n, 1.0 / SR)
    mask = (1.0 / (1.0 + np.exp(-(freqs - low) / 300.0))) * (1.0 / (1.0 + np.exp((freqs - high) / 500.0)))
    mono = np.fft.irfft(np.fft.rfft(noise) * mask, n)
    mono = mono / (np.sqrt(np.mean(mono**2)) + 1e-9)
    env = (1.0 - np.exp(-t / 0.0015)) * np.exp(-t / (dur * 0.24))
    gl, gr = pan_gains(pan)
    return np.stack([mono * env * gl, mono * env * gr], axis=1) * amp


class Mix:
    def __init__(self, duration: float):
        self.duration = duration
        self.buf = np.zeros((int(duration * SR), 2), dtype=np.float64)

    def add(self, start: float, block: np.ndarray, gain: float = 1.0) -> None:
        if block.ndim == 1:
            block = np.stack([block, block], axis=1)
        i0 = int(round(start * SR))
        if i0 < 0:
            block = block[-i0:]
            i0 = 0
        n = min(len(block), len(self.buf) - i0)
        if n > 0:
            self.buf[i0 : i0 + n] += block[:n] * gain


def add_warm_notes(
    mix: Mix,
    notes: list[int],
    starts: list[float],
    dur: float,
    amp: float = 0.26,
    bright: float = 0.6,
    soft: bool = False,
) -> None:
    pans = [-0.22, 0.18, -0.08, 0.24, 0.0, -0.3, 0.3]
    for i, (note, start) in enumerate(zip(notes, starts)):
        mix.add(start, warm_bell(midi(note), dur, amp=amp, pan=pans[i % len(pans)], bright=bright, soft=soft))


def add_glass_notes(
    mix: Mix,
    notes: list[int],
    starts: list[float],
    dur: float,
    amp: float = 0.22,
    bright: float = 1.05,
    shimmer: float = 0.5,
) -> None:
    pans = [-0.3, 0.24, -0.12, 0.32, 0.0, -0.36, 0.18]
    for i, (note, start) in enumerate(zip(notes, starts)):
        mix.add(start, glass(midi(note), dur, amp=amp, pan=pans[i % len(pans)], bright=bright, shimmer=shimmer))


def add_pad_chord(
    mix: Mix,
    notes: list[int],
    start: float,
    dur: float,
    amp: float = 0.07,
    attack: float = 0.25,
    release: float = 0.9,
    bright: float = 0.55,
) -> None:
    for i, note in enumerate(notes):
        pan = (-0.35, 0.3, -0.12, 0.15, 0.0)[i % 5]
        mix.add(start, pad(midi(note), dur, amp=amp, attack=attack, release=release, bright=bright, pan=pan))


def add_sparkles(mix: Mix, starts: list[float], notes: list[int] | None = None, amp: float = 0.035) -> None:
    notes = notes or [98, 100, 102, 105, 107, 110]
    pans = [-0.55, 0.5, -0.25, 0.35, 0.0, 0.6]
    for i, start in enumerate(starts):
        mix.add(start, glass(midi(notes[i % len(notes)]), 0.5, amp=amp, pan=pans[i % len(pans)], bright=1.25, shimmer=0.8))


def add_air(mix: Mix, start: float, dur: float, amp: float = 0.035, seed: int = 1, low: float = 1800.0, high: float = 11000.0, attack: float = 0.15, release: float = 0.8) -> None:
    mix.add(start, filtered_noise(dur, low, high, seed=seed, amp=amp, attack=attack, release=release, pan=-0.22))
    mix.add(start, filtered_noise(dur, low, high, seed=seed + 31, amp=amp, attack=attack, release=release, pan=0.22))


def convolve_reverb(signal: np.ndarray, amount: float = 0.32, decay: float = 0.6, seed: int = 1) -> np.ndarray:
    """Add a stereo convolution reverb with a smooth synthetic impulse response."""
    n_ir = int(min(2.1, max(0.5, decay * 4.2)) * SR)
    t_ir = np.arange(n_ir) / SR
    rng = np.random.default_rng(seed)
    window = np.hanning(21)
    window /= window.sum()
    irs = []
    for _ in range(2):
        noise = rng.standard_normal(n_ir)
        smoothed = np.convolve(noise, window, mode="same")
        ir = smoothed * np.exp(-t_ir / decay)
        # Sparse early reflections give depth and a slight room impression.
        for delay_ms, gain in ((11.0, 0.45), (19.0, 0.32), (29.0, 0.25), (43.0, 0.18), (67.0, 0.12)):
            idx = int(delay_ms * SR / 1000.0)
            if idx < n_ir:
                ir[idx] += gain * (1.0 if rng.random() > 0.5 else -1.0)
        ir[: int(0.008 * SR)] *= np.linspace(0.0, 1.0, int(0.008 * SR))
        ir[-int(0.10 * SR) :] *= np.linspace(1.0, 0.0, int(0.10 * SR))
        ir /= math.sqrt(float(np.sum(ir**2))) + 1e-9
        irs.append(ir)
    n = len(signal)
    nfft = 1 << (2 * n - 1).bit_length()
    wet = np.zeros_like(signal)
    for ch in range(2):
        wet[:, ch] = np.fft.irfft(np.fft.rfft(signal[:, ch], nfft) * np.fft.rfft(irs[ch], nfft), nfft)[:n]
    return signal + wet * amount


def finalize(mix: Mix, reverb: float = 0.28, decay: float = 0.55, seed: int = 1, peak: float = 0.87, width: float = 1.22) -> np.ndarray:
    buf = mix.buf.copy()
    buf -= buf.mean(axis=0, keepdims=True)
    if reverb > 0:
        buf = convolve_reverb(buf, amount=reverb, decay=decay, seed=seed)
    # Gentle stereo widening; bass remains centred.
    mid = (buf[:, 0] + buf[:, 1]) * 0.5
    side = (buf[:, 0] - buf[:, 1]) * 0.5 * width
    buf[:, 0] = mid + side
    buf[:, 1] = mid - side
    # Soft-knee limiter and clean edges.
    buf -= buf.mean(axis=0, keepdims=True)
    ceiling = float(np.max(np.abs(buf))) + 1e-9
    buf = np.tanh(buf / ceiling * 1.25) / math.tanh(1.25)
    n = len(buf)
    fade_in = min(n // 2, int(0.004 * SR))
    fade_out = min(n // 2, int(0.11 * SR))
    if fade_in > 0:
        buf[:fade_in] *= np.sin(np.linspace(0.0, math.pi / 2.0, fade_in))[:, None] ** 2
    if fade_out > 0:
        buf[-fade_out:] *= np.cos(np.linspace(0.0, math.pi / 2.0, fade_out))[:, None] ** 2
    buf = buf / (float(np.max(np.abs(buf))) + 1e-9) * peak
    return np.clip(buf, -1.0, 1.0)


def render_event(event_id: str, edition: str) -> np.ndarray:
    """Windows-flavoured arrangements.

    Win10: тёплый FM-«электропиано»/колокольчик, плотные мажорные трезвучия,
           короткая комната — «та-да-да-ДАА» в духе Windows Logon.
    Win11: воздушные стеклянные колокольчики, широкие квинты и большие терции,
           длинный светлый холл, шёпот воздуха — «мерцающий» мягкий вздох.

    Нотами описаны вайбы, а не копии проприетарных файлов Microsoft:
      startup  11: D5 E5 F#5 A5 B5 D6 (восходящее пентатоническое арпеджио D-dur)
      startup  10: D4 A4 D5 F#5 A5       (героическое восходящее D-dur)
      logon    10: D5 F#5 A5 D6          (быстрый восходящий аккорд-«динь»)
      logon    11: A5 D6                 (две воздушные ноты)
      notify   10: A6 F#6                (яркий «динь-дон» сверху вниз)
      notify   11: A5 D6                 (мягкий восходящий «блинг»)
      error    10: A4 F4                 (низкое нисходящее «дун-дун»)
      error    11: F#4 D4                (приглушённое нисходящее)
      question 10: C5 E5 G5              (вопросительное восходящее трезвучие)
      mail     10: F5 A5 C6              (быстрая почтовая трель)
      device   10: A6 E6                 (классический «дзинь» оборудования)
      new-hw   10: D5 E5 F#5 A5          (короткое арпеджио)
    """
    e = edition
    if event_id == "startup":
        if e == "10":
            dur = 3.1
            m = Mix(dur)
            add_pad_chord(m, [38, 50, 57, 62, 66], 0.0, 3.0, amp=0.11, attack=0.18, release=1.5, bright=0.52)
            m.add(0.0, thump(96, 0.26, amp=0.17, end_ratio=0.58))
            add_air(m, 0.0, 1.3, amp=0.02, seed=101, low=700, high=6000, attack=0.22, release=0.4)
            # «Та-да-да-ДАА»: героическое восходящее D-dur.
            add_warm_notes(m, [62, 69, 74], [0.0, 0.24, 0.47], 2.3, amp=0.30, bright=0.66)
            add_warm_notes(m, [78, 81], [0.72, 0.98], 2.1, amp=0.33, bright=0.72)
            add_warm_notes(m, [86], [1.32], 1.6, amp=0.11, bright=0.55)
            add_glass_notes(m, [86, 90], [0.98, 1.16], 1.4, amp=0.045, bright=1.0, shimmer=0.3)
            mix = finalize(m, reverb=0.3, decay=0.66, seed=110, peak=0.9, width=1.18)
        else:
            dur = 3.4
            m = Mix(dur)
            add_air(m, 0.0, 2.5, amp=0.04, seed=111, low=1500, high=11000, attack=0.4, release=1.0)
            add_pad_chord(m, [50, 57, 62, 66, 69], 0.0, 3.3, amp=0.08, attack=0.5, release=1.9, bright=0.62)
            # Восходящее пентатоническое арпеджио D5 E5 F#5 A5 B5 D6.
            add_glass_notes(m, [74, 76, 78, 81, 83, 86], [0.05, 0.19, 0.33, 0.48, 0.64, 0.82], 2.3, amp=0.22, bright=1.08, shimmer=0.6)
            add_glass_notes(m, [90], [1.08], 1.7, amp=0.06, bright=0.96, shimmer=0.75)
            add_sparkles(m, [0.9, 1.08, 1.3, 1.5], [98, 102, 105, 107], amp=0.03)
            mix = finalize(m, reverb=0.46, decay=0.98, seed=111, peak=0.86, width=1.3)
        return mix
    if event_id == "shutdown":
        if e == "10":
            dur = 2.5
            m = Mix(dur)
            add_pad_chord(m, [38, 50, 57, 62], 0.0, dur, amp=0.09, attack=0.14, release=1.5, bright=0.46)
            m.add(0.0, thump(88, 0.24, amp=0.12, end_ratio=0.56))
            # Нисходящее D-dur: A5 F#5 D5 A4.
            add_warm_notes(m, [81, 78, 74, 69], [0.0, 0.23, 0.49, 0.78], 1.8, amp=0.3, bright=0.58)
            add_warm_notes(m, [62], [1.08], 1.3, amp=0.14, bright=0.42)
            mix = finalize(m, reverb=0.3, decay=0.64, seed=210, peak=0.87)
        else:
            dur = 2.7
            m = Mix(dur)
            add_air(m, 0.0, 1.9, amp=0.032, seed=211, attack=0.16, release=0.6)
            add_pad_chord(m, [50, 57, 62, 66], 0.0, dur, amp=0.07, attack=0.2, release=1.8, bright=0.55)
            # Нисходящие «капли» D6 A5 F#5 D5.
            add_glass_notes(m, [86, 81, 78, 74], [0.0, 0.2, 0.42, 0.68], 1.8, amp=0.2, bright=0.98, shimmer=0.4)
            add_sparkles(m, [0.4, 0.72, 1.02], [98, 93, 102], amp=0.022)
            mix = finalize(m, reverb=0.44, decay=0.9, seed=211, peak=0.85)
        return mix
    if event_id == "logon":
        if e == "10":
            dur = 1.35
            m = Mix(dur)
            add_pad_chord(m, [50, 57, 62, 66], 0.0, dur, amp=0.055, attack=0.08, release=0.9, bright=0.48)
            # Быстрый восходящий аккорд D5 F#5 A5 D6 — «динь».
            add_warm_notes(m, [74, 78, 81, 86], [0.0, 0.075, 0.15, 0.235], 1.05, amp=0.29, bright=0.68)
            m.add(0.0, tick(0.03, amp=0.03, seed=310, low=2500, high=8000))
            mix = finalize(m, reverb=0.27, decay=0.5, seed=310, peak=0.86)
        else:
            dur = 1.5
            m = Mix(dur)
            add_air(m, 0.0, 1.0, amp=0.026, seed=311, attack=0.08, release=0.36)
            add_pad_chord(m, [57, 62, 66, 69], 0.0, dur, amp=0.05, attack=0.12, release=1.0, bright=0.52)
            add_glass_notes(m, [81, 86], [0.0, 0.14], 1.2, amp=0.23, bright=1.05, shimmer=0.55)
            add_sparkles(m, [0.2, 0.34], [93, 98], amp=0.028)
            mix = finalize(m, reverb=0.4, decay=0.74, seed=311, peak=0.84)
        return mix
    if event_id == "logoff":
        if e == "10":
            dur = 1.3
            m = Mix(dur)
            add_pad_chord(m, [50, 57, 62], 0.0, dur, amp=0.05, attack=0.1, release=0.9, bright=0.44)
            add_warm_notes(m, [86, 81, 78, 74], [0.0, 0.09, 0.19, 0.31], 0.95, amp=0.27, bright=0.58)
            mix = finalize(m, reverb=0.27, decay=0.5, seed=410, peak=0.83)
        else:
            dur = 1.45
            m = Mix(dur)
            add_air(m, 0.0, 1.0, amp=0.026, seed=411, attack=0.08, release=0.4)
            add_pad_chord(m, [54, 57, 62], 0.0, dur, amp=0.05, attack=0.1, release=1.05, bright=0.5)
            add_glass_notes(m, [86, 81, 78], [0.0, 0.13, 0.28], 1.05, amp=0.195, bright=0.98, shimmer=0.42)
            mix = finalize(m, reverb=0.38, decay=0.72, seed=411, peak=0.82)
        return mix
    if event_id == "unlock":
        if e == "10":
            dur = 0.78
            m = Mix(dur)
            add_warm_notes(m, [74, 78, 81], [0.0, 0.07, 0.14], 0.62, amp=0.24, bright=0.68, soft=True)
            m.add(0.0, tick(0.03, amp=0.035, seed=510, low=2200, high=7500))
            mix = finalize(m, reverb=0.22, decay=0.4, seed=510, peak=0.82)
        else:
            dur = 0.95
            m = Mix(dur)
            add_air(m, 0.0, 0.66, amp=0.024, seed=511, attack=0.05, release=0.28)
            add_glass_notes(m, [81, 86], [0.0, 0.085], 0.78, amp=0.22, bright=1.1, shimmer=0.62)
            add_pad_chord(m, [62, 69, 74], 0.0, dur, amp=0.036, attack=0.07, release=0.66, bright=0.5)
            add_sparkles(m, [0.17, 0.28], [93, 98], amp=0.03)
            mix = finalize(m, reverb=0.36, decay=0.58, seed=511, peak=0.83)
        return mix
    if event_id == "lock":
        if e == "10":
            dur = 0.52
            m = Mix(dur)
            m.add(0.0, tick(0.035, amp=0.035, seed=610, low=1200, high=4500))
            add_warm_notes(m, [81, 74], [0.0, 0.08], 0.44, amp=0.22, bright=0.42, soft=True)
            mix = finalize(m, reverb=0.16, decay=0.34, seed=610, peak=0.78, width=1.06)
        else:
            dur = 0.62
            m = Mix(dur)
            add_air(m, 0.0, 0.4, amp=0.02, seed=611, low=1800, high=8000, attack=0.04, release=0.18)
            add_glass_notes(m, [74, 69], [0.0, 0.095], 0.5, amp=0.18, bright=0.8, shimmer=0.24)
            add_pad_chord(m, [50, 57], 0.0, dur, amp=0.03, attack=0.06, release=0.44, bright=0.4)
            mix = finalize(m, reverb=0.3, decay=0.48, seed=611, peak=0.78)
        return mix
    if event_id == "notification":
        if e == "10":
            dur = 0.92
            m = Mix(dur)
            # Классический «динь-дон»: яркая верхняя нота A6 и отклик F#6.
            m.add(0.0, warm_bell(midi(93), 0.86, amp=0.33, bright=0.72))
            m.add(0.0, glass(midi(93), 0.6, amp=0.08, bright=1.1, shimmer=0.3))
            m.add(0.115, warm_bell(midi(90), 0.76, amp=0.24, bright=0.62))
            m.add(0.115, glass(midi(90), 0.5, amp=0.05, bright=1.0, shimmer=0.3))
            mix = finalize(m, reverb=0.26, decay=0.5, seed=710, peak=0.84)
        else:
            dur = 1.05
            m = Mix(dur)
            add_air(m, 0.0, 0.7, amp=0.022, seed=711, attack=0.03, release=0.26)
            add_glass_notes(m, [81, 86], [0.0, 0.105], 0.92, amp=0.25, bright=1.12, shimmer=0.62)
            add_pad_chord(m, [62, 69, 74, 81], 0.0, dur, amp=0.028, attack=0.07, release=0.74, bright=0.5)
            add_sparkles(m, [0.16, 0.26], [93, 98], amp=0.03)
            mix = finalize(m, reverb=0.42, decay=0.7, seed=711, peak=0.83)
        return mix
    if event_id == "reminder":
        if e == "10":
            dur = 1.32
            m = Mix(dur)
            add_pad_chord(m, [57, 64, 69], 0.0, dur, amp=0.035, attack=0.09, release=0.95, bright=0.44)
            # Три мягких восходящих удара C6 D6 E6.
            for i, (note, start) in enumerate(zip([84, 86, 88], [0.0, 0.13, 0.27])):
                m.add(start, marimba(midi(note), 0.95, amp=0.25, pan=(-0.2, 0.18, 0.0)[i], bright=0.75))
            mix = finalize(m, reverb=0.28, decay=0.56, seed=810, peak=0.83)
        else:
            dur = 1.5
            m = Mix(dur)
            add_air(m, 0.0, 0.95, amp=0.024, seed=811, attack=0.05, release=0.34)
            add_pad_chord(m, [62, 66, 69, 74], 0.0, dur, amp=0.04, attack=0.11, release=1.05, bright=0.52)
            add_glass_notes(m, [86, 90, 93], [0.0, 0.12, 0.25], 1.15, amp=0.2, bright=1.06, shimmer=0.56)
            add_sparkles(m, [0.3, 0.44], [98, 102], amp=0.028)
            mix = finalize(m, reverb=0.42, decay=0.74, seed=811, peak=0.82)
        return mix
    if event_id == "mail":
        if e == "10":
            dur = 1.05
            m = Mix(dur)
            add_pad_chord(m, [53, 57, 60, 65], 0.0, dur, amp=0.034, attack=0.07, release=0.7, bright=0.42)
            # Почтовая трель F5 A5 C6.
            add_warm_notes(m, [77, 81, 84], [0.0, 0.085, 0.17], 0.9, amp=0.27, bright=0.62)
            m.add(0.0, tick(0.03, amp=0.025, seed=910, low=2200, high=7000))
            mix = finalize(m, reverb=0.28, decay=0.52, seed=910, peak=0.83)
        else:
            dur = 1.2
            m = Mix(dur)
            add_air(m, 0.0, 0.78, amp=0.023, seed=911, attack=0.04, release=0.28)
            add_pad_chord(m, [60, 65, 69, 72], 0.0, dur, amp=0.036, attack=0.09, release=0.82, bright=0.52)
            add_glass_notes(m, [84, 88, 91], [0.0, 0.095, 0.19], 0.98, amp=0.21, bright=1.08, shimmer=0.55)
            mix = finalize(m, reverb=0.38, decay=0.66, seed=911, peak=0.82)
        return mix
    if event_id == "message":
        if e == "10":
            dur = 0.62
            m = Mix(dur)
            m.add(0.0, thump(180, 0.08, amp=0.1))
            for i, (note, start) in enumerate(zip([86, 81], [0.0, 0.09])):
                m.add(start, marimba(midi(note), 0.5, amp=0.25, pan=(-0.15, 0.18)[i], bright=0.72))
            mix = finalize(m, reverb=0.22, decay=0.4, seed=1010, peak=0.82)
        else:
            dur = 0.78
            m = Mix(dur)
            m.add(0.0, thump(190, 0.08, amp=0.08))
            add_air(m, 0.0, 0.5, amp=0.02, seed=1011, attack=0.03, release=0.18)
            add_glass_notes(m, [84, 88], [0.0, 0.07], 0.68, amp=0.21, bright=1.1, shimmer=0.5)
            add_sparkles(m, [0.1], [96], amp=0.028)
            mix = finalize(m, reverb=0.34, decay=0.52, seed=1011, peak=0.81)
        return mix
    if event_id == "error":
        if e == "10":
            dur = 1.0
            m = Mix(dur)
            # Низкое «дун-дун»: A4 → F4, плотный колокол.
            m.add(0.0, warm_bell(midi(69), 0.62, amp=0.34, bright=0.74))
            m.add(0.0, warm_bell(midi(45), 0.62, amp=0.08, bright=0.4, soft=True))
            m.add(0.2, warm_bell(midi(65), 0.66, amp=0.34, bright=0.72))
            m.add(0.2, warm_bell(midi(41), 0.66, amp=0.09, bright=0.38, soft=True))
            m.add(0.0, tick(0.035, amp=0.045, seed=1110, low=900, high=4500))
            mix = finalize(m, reverb=0.18, decay=0.4, seed=1110, peak=0.85, width=1.06)
        else:
            dur = 0.95
            m = Mix(dur)
            add_pad_chord(m, [42, 50], 0.0, dur, amp=0.04, attack=0.05, release=0.7, bright=0.32)
            add_glass_notes(m, [66, 62], [0.0, 0.16], 0.78, amp=0.22, bright=0.86, shimmer=0.26)
            mix = finalize(m, reverb=0.32, decay=0.56, seed=1111, peak=0.82)
        return mix
    if event_id == "warning":
        if e == "10":
            dur = 0.92
            m = Mix(dur)
            add_pad_chord(m, [52, 59], 0.0, dur, amp=0.03, attack=0.06, release=0.68, bright=0.4)
            add_warm_notes(m, [79, 79], [0.0, 0.17], 0.56, amp=0.28, bright=0.7)
            mix = finalize(m, reverb=0.22, decay=0.46, seed=1210, peak=0.82)
        else:
            dur = 1.02
            m = Mix(dur)
            add_air(m, 0.0, 0.66, amp=0.022, seed=1211, attack=0.04, release=0.24)
            add_pad_chord(m, [59, 64, 69], 0.0, dur, amp=0.036, attack=0.07, release=0.76, bright=0.48)
            add_glass_notes(m, [81, 85], [0.0, 0.155], 0.74, amp=0.225, bright=1.04, shimmer=0.48)
            mix = finalize(m, reverb=0.35, decay=0.58, seed=1211, peak=0.81)
        return mix
    if event_id == "question":
        if e == "10":
            dur = 0.86
            m = Mix(dur)
            # Вопросительное восходящее C5 E5 G5.
            add_warm_notes(m, [72, 76, 79], [0.0, 0.1, 0.2], 0.68, amp=0.25, bright=0.6, soft=True)
            add_pad_chord(m, [48, 55, 60], 0.0, dur, amp=0.03, attack=0.07, release=0.58, bright=0.4)
            mix = finalize(m, reverb=0.25, decay=0.48, seed=1310, peak=0.8)
        else:
            dur = 0.9
            m = Mix(dur)
            add_air(m, 0.0, 0.55, amp=0.02, seed=1311, attack=0.04, release=0.22)
            add_glass_notes(m, [74, 81], [0.0, 0.12], 0.76, amp=0.22, bright=1.02, shimmer=0.45)
            add_pad_chord(m, [62, 66, 69], 0.0, dur, amp=0.032, attack=0.08, release=0.6, bright=0.46)
            mix = finalize(m, reverb=0.36, decay=0.6, seed=1311, peak=0.8)
        return mix
    if event_id == "battery-low":
        if e == "10":
            dur = 1.05
            m = Mix(dur)
            add_pad_chord(m, [40, 47], 0.0, dur, amp=0.045, attack=0.09, release=0.8, bright=0.32)
            # Две нисходящие «капли» E5 → C5.
            add_warm_notes(m, [76, 72], [0.0, 0.21], 0.66, amp=0.27, bright=0.55, soft=True)
            mix = finalize(m, reverb=0.22, decay=0.46, seed=1410, peak=0.8)
        else:
            dur = 1.12
            m = Mix(dur)
            add_air(m, 0.0, 0.76, amp=0.02, seed=1411, low=1200, high=7000, attack=0.06, release=0.3)
            add_pad_chord(m, [48, 55], 0.0, dur, amp=0.04, attack=0.09, release=0.86, bright=0.36)
            add_glass_notes(m, [76, 72], [0.0, 0.19], 0.76, amp=0.2, bright=0.78, shimmer=0.3)
            mix = finalize(m, reverb=0.32, decay=0.56, seed=1411, peak=0.78)
        return mix
    if event_id == "battery-critical":
        if e == "10":
            dur = 1.3
            m = Mix(dur)
            add_pad_chord(m, [40, 47, 52], 0.0, dur, amp=0.04, attack=0.06, release=0.95, bright=0.32)
            # Настойчивые короткие «бип-бип-бип».
            for start in (0.0, 0.17, 0.34, 0.51):
                m.add(start, marimba(midi(81), 0.22, amp=0.26, pan=0.0, bright=0.9))
                m.add(start, warm_bell(midi(69), 0.22, amp=0.08, bright=0.5, soft=True))
            mix = finalize(m, reverb=0.2, decay=0.44, seed=1510, peak=0.84, width=1.06)
        else:
            dur = 1.42
            m = Mix(dur)
            add_air(m, 0.0, 0.95, amp=0.02, seed=1511, low=1000, high=7500, attack=0.05, release=0.3)
            add_pad_chord(m, [50, 57, 62], 0.0, dur, amp=0.04, attack=0.08, release=1.0, bright=0.4)
            for start in (0.0, 0.19, 0.38):
                m.add(start, glass(midi(83), 0.42, amp=0.22, pan=0.0, bright=0.95, shimmer=0.2))
            m.add(0.0, thump(105, 0.14, amp=0.09))
            mix = finalize(m, reverb=0.32, decay=0.58, seed=1511, peak=0.82)
        return mix
    if event_id == "power-connect":
        if e == "10":
            dur = 1.02
            m = Mix(dur)
            m.add(0.0, tick(0.04, amp=0.06, seed=1610, low=1000, high=5500))
            add_pad_chord(m, [50, 57, 62], 0.0, dur, amp=0.045, attack=0.08, release=0.8, bright=0.42)
            add_warm_notes(m, [74, 78, 81], [0.0, 0.09, 0.19], 0.86, amp=0.27, bright=0.66)
            mix = finalize(m, reverb=0.26, decay=0.5, seed=1610, peak=0.83)
        else:
            dur = 1.16
            m = Mix(dur)
            m.add(0.0, tick(0.035, amp=0.04, seed=1611, low=2000, high=7500))
            add_air(m, 0.0, 0.85, amp=0.024, seed=1611, attack=0.05, release=0.3)
            add_pad_chord(m, [50, 57, 62, 69], 0.0, dur, amp=0.042, attack=0.09, release=0.92, bright=0.5)
            add_glass_notes(m, [76, 81, 86], [0.0, 0.085, 0.18], 0.92, amp=0.22, bright=1.08, shimmer=0.56)
            add_sparkles(m, [0.3, 0.42], [98, 102], amp=0.026)
            mix = finalize(m, reverb=0.38, decay=0.64, seed=1611, peak=0.82)
        return mix
    if event_id == "device-connect":
        if e == "10":
            dur = 0.68
            m = Mix(dur)
            m.add(0.0, thump(170, 0.08, amp=0.1))
            # Классический «дзинь»: A6 с тёплым откликом E6.
            m.add(0.0, warm_bell(midi(93), 0.62, amp=0.3, bright=0.74))
            m.add(0.0, glass(midi(93), 0.5, amp=0.08, bright=1.1, shimmer=0.3))
            m.add(0.07, warm_bell(midi(88), 0.56, amp=0.2, bright=0.62))
            mix = finalize(m, reverb=0.24, decay=0.42, seed=1710, peak=0.83)
        else:
            dur = 0.8
            m = Mix(dur)
            m.add(0.0, thump(185, 0.07, amp=0.08))
            add_air(m, 0.0, 0.52, amp=0.022, seed=1711, attack=0.03, release=0.2)
            add_glass_notes(m, [76, 81, 86], [0.0, 0.07, 0.14], 0.66, amp=0.205, bright=1.08, shimmer=0.52)
            add_sparkles(m, [0.16], [98], amp=0.026)
            mix = finalize(m, reverb=0.34, decay=0.54, seed=1711, peak=0.82)
        return mix
    if event_id == "device-disconnect":
        if e == "10":
            dur = 0.64
            m = Mix(dur)
            m.add(0.0, thump(140, 0.08, amp=0.085, end_ratio=0.62))
            add_warm_notes(m, [86, 81], [0.0, 0.1], 0.54, amp=0.25, bright=0.56)
            mix = finalize(m, reverb=0.22, decay=0.42, seed=1810, peak=0.8)
        else:
            dur = 0.76
            m = Mix(dur)
            m.add(0.0, thump(155, 0.07, amp=0.07, end_ratio=0.6))
            add_air(m, 0.0, 0.46, amp=0.02, seed=1811, attack=0.03, release=0.18)
            add_glass_notes(m, [81, 76], [0.0, 0.095], 0.62, amp=0.19, bright=0.94, shimmer=0.36)
            mix = finalize(m, reverb=0.32, decay=0.54, seed=1811, peak=0.8)
        return mix
    if event_id == "print-complete":
        if e == "10":
            dur = 1.0
            m = Mix(dur)
            m.add(0.0, tick(0.045, amp=0.06, seed=1910, low=1000, high=4500))
            add_pad_chord(m, [55, 60, 64], 0.0, dur, amp=0.03, attack=0.09, release=0.78, bright=0.4)
            # Одиночный яркий «динь» A5 + мягкий октавный отзвук A4.
            m.add(0.06, warm_bell(midi(81), 0.86, amp=0.3, bright=0.66))
            m.add(0.06, warm_bell(midi(69), 0.8, amp=0.08, bright=0.4, soft=True))
            mix = finalize(m, reverb=0.27, decay=0.5, seed=1910, peak=0.82)
        else:
            dur = 1.1
            m = Mix(dur)
            m.add(0.0, tick(0.04, amp=0.04, seed=1912, low=1800, high=6500))
            add_air(m, 0.04, 0.8, amp=0.022, seed=1913, attack=0.05, release=0.3)
            add_pad_chord(m, [57, 64, 69, 76], 0.0, dur, amp=0.036, attack=0.11, release=0.9, bright=0.46)
            add_glass_notes(m, [81, 88], [0.07, 0.19], 0.9, amp=0.21, bright=1.05, shimmer=0.52)
            add_sparkles(m, [0.26, 0.38], [100, 105], amp=0.024)
            mix = finalize(m, reverb=0.37, decay=0.64, seed=1911, peak=0.81)
        return mix
    if event_id == "new-hardware":
        if e == "10":
            dur = 1.42
            m = Mix(dur)
            add_pad_chord(m, [50, 57, 62, 66], 0.0, dur, amp=0.04, attack=0.1, release=1.1, bright=0.42)
            # Короткое арпеджио D5 E5 F#5 A5.
            add_warm_notes(m, [74, 76, 78, 81], [0.0, 0.085, 0.17, 0.265], 1.05, amp=0.27, bright=0.64)
            add_sparkles(m, [0.36, 0.48, 0.6], [96, 100, 103], amp=0.032)
            mix = finalize(m, reverb=0.3, decay=0.6, seed=2010, peak=0.84)
        else:
            dur = 1.6
            m = Mix(dur)
            add_air(m, 0.0, 1.15, amp=0.025, seed=2011, attack=0.06, release=0.42)
            add_pad_chord(m, [50, 57, 62, 66, 69], 0.0, dur, amp=0.045, attack=0.13, release=1.25, bright=0.52)
            add_glass_notes(m, [74, 78, 81, 86, 90], [0.0, 0.08, 0.17, 0.27, 0.38], 1.25, amp=0.2, bright=1.08, shimmer=0.56)
            add_sparkles(m, [0.48, 0.62, 0.78, 0.92], [98, 102, 105, 98], amp=0.03)
            mix = finalize(m, reverb=0.42, decay=0.76, seed=2011, peak=0.83)
        return mix
    raise KeyError(event_id)


EVENTS = [
    ("startup", "Запуск Winly", "Приветственная тема входа: тёплое D-dur Win10 или воздушное арпеджио Win11", "power"),
    ("shutdown", "Завершение работы", "Мягкое нисходящее прощание при выключении", "power"),
    ("logon", "Вход в систему", "Короткий восходящий аккорд-«динь» успешного входа", "account"),
    ("logoff", "Выход из системы", "Нисходящий сигнал завершения сеанса", "account"),
    ("unlock", "Разблокировка", "Лёгкий подъём после экрана блокировки", "account"),
    ("lock", "Блокировка", "Сдержанный нисходящий сигнал постановки на замок", "account"),
    ("notification", "Уведомление", "Основной сигнал баннера: «динь-дон» Win10 или «блинг» Win11", "notification"),
    ("reminder", "Напоминание", "Тёплая восходящая фраза для календаря и будильника", "notification"),
    ("mail", "Новая почта", "Быстрая почтовая трель из трёх нот", "notification"),
    ("message", "Сообщение", "Быстрый двухнотный отклик для чатов", "notification"),
    ("error", "Ошибка", "Заметное низкое «дун-дун», но не резкое", "alert"),
    ("warning", "Предупреждение", "Двойное мягкое предупреждение", "alert"),
    ("question", "Вопрос", "Вопросительная восходящая интонация", "alert"),
    ("battery-low", "Низкий заряд", "Спокойное нисходящее напоминание подключить питание", "device"),
    ("battery-critical", "Критический заряд", "Настойчивые короткие сигналы батареи", "device"),
    ("power-connect", "Питание подключено", "Восходящий отклик на зарядное устройство", "device"),
    ("device-connect", "Устройство подключено", "Классический «дзинь» USB или Bluetooth", "device"),
    ("device-disconnect", "Устройство отключено", "Нисходящий сигнал извлечения устройства", "device"),
    ("print-complete", "Печать завершена", "Тихий щелчок и подтверждающий «динь»", "device"),
    ("new-hardware", "Новое оборудование", "Короткое арпеджио обнаружения устройства", "device"),
]


def write_wav(path: pathlib.Path, samples: np.ndarray) -> None:
    pcm = (np.clip(samples, -1.0, 1.0) * 32767.0).astype("<i2")
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(2)
        handle.setsampwidth(2)
        handle.setframerate(SR)
        handle.writeframes(pcm.tobytes())


def generate_sounds(root: pathlib.Path, public: pathlib.Path) -> None:
    sounds_dir = public / "sounds"
    sounds_dir.mkdir(parents=True, exist_ok=True)
    manifest = []
    total_bytes = 0
    for index, (event_id, name, description, category) in enumerate(EVENTS):
        variants = {}
        for edition in ("10", "11"):
            samples = render_event(event_id, edition)
            filename = f"{event_id}-{edition}.wav"
            path = sounds_dir / filename
            write_wav(path, samples)
            total_bytes += path.stat().st_size
            variants[edition] = {
                "file": filename,
                "duration": round(len(samples) / SR, 3),
                "channels": 2,
                "sample_rate": SR,
            }
        manifest.append(
            {
                "id": event_id,
                "name": name,
                "description": description,
                "category": category,
                "variants": variants,
            }
        )
    text = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    catalog = root / "catalog"
    catalog.mkdir(exist_ok=True)
    (catalog / "sounds.json").write_text(text, encoding="utf-8")
    (sounds_dir / "manifest.json").write_text(text, encoding="utf-8")
    generated = root / "apps" / "hub" / "src" / "generated"
    generated.mkdir(parents=True, exist_ok=True)
    (generated / "sounds.json").write_text(text, encoding="utf-8")
    print(f"Generated {len(EVENTS)} system events x 2 editions = {len(EVENTS) * 2} stereo WAV files ({total_bytes / 1024 / 1024:.1f} MiB)")


if __name__ == "__main__":
    generate_sounds(pathlib.Path(__file__).resolve().parent.parent, pathlib.Path(__file__).resolve().parent.parent / "assets" / "public")

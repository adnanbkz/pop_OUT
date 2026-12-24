//! Sines and powers that give the same pixels on Windows, Linux and macOS.

pub use std::f32::consts::{PI, TAU};

pub fn sin(x: f32) -> f32 {
    libm::sinf(x)
}

pub fn cos(x: f32) -> f32 {
    libm::cosf(x)
}

pub fn pow(x: f32, n: f32) -> f32 {
    libm::powf(x, n)
}

/// A smooth swing: `t` in turns, result -1..1.
pub fn wave(t: f32) -> f32 {
    sin(t * TAU)
}

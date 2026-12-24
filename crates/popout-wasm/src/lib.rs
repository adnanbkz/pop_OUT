//! The rules for a browser or a web view. JavaScript writes `["function", argument, ...]` as JSON
//! in the memory of this module, calls, and reads the answer from the same memory. Nothing is
//! imported: this file can calculate and nothing else, no clock, no network, no screen.
//!
//! There are three exports instead of a generated binding for each function: the file is smaller, no
//! extra tool is needed to build it, and `core.ts` gives every rule its name and types.
//!
//! There is no `unsafe` block here. The attribute that keeps the name of an export counts as unsafe
//! for the compiler, because two exports with the same name would clash; these are the only ones.
#![deny(unsafe_code)]
use popout_core::call::{call as call_rule, Memory};
use popout_core::raw::Raw;
use std::cell::RefCell;

#[derive(Default)]
struct Desk {
    question: Vec<u8>,
    answer: Vec<u8>,
    memory: Memory,
}

thread_local! {
    static DESK: RefCell<Desk> = RefCell::new(Desk::default());
}

/// Makes room for a question of this many bytes and says where to write it.
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn reserve(length: usize) -> *const u8 {
    DESK.with_borrow_mut(|desk| {
        desk.question.clear();
        desk.question.resize(length, 0);
        desk.question.as_ptr()
    })
}

/// Answers the question. Gives the length of the answer, below zero when it is an error message.
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn call() -> i32 {
    DESK.with_borrow_mut(|desk| {
        desk.answer.clear();
        match answer(desk) {
            Ok(()) => desk.answer.len() as i32,
            Err(message) => {
                desk.answer = message.into_bytes();
                -(desk.answer.len() as i32)
            }
        }
    })
}

/// Where the answer is, until the next call.
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn answer_at() -> *const u8 {
    DESK.with_borrow(|desk| desk.answer.as_ptr())
}

fn answer(desk: &mut Desk) -> Result<(), String> {
    let question: Raw =
        serde_json::from_slice(&desk.question).map_err(|_| "this is not JSON".to_string())?;
    let Some([Raw::Text(name), args @ ..]) = question.list() else {
        return Err("the name of a rule comes first".to_string());
    };
    let mut out = serde_json::Serializer::new(&mut desk.answer);
    call_rule(name, args, &mut desk.memory, &mut out).map_err(|error| format!("{name}: {error}"))
}

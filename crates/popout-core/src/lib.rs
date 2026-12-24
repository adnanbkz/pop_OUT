//! The rules of pop_OUT, once for every app: what counts as focus, when the pet comes, what may be
//! blocked, the tasks of the day and the statistics.
//!
//! Nothing here reads a clock, a disk or a network, and nothing runs in the background. The caller
//! passes the time (`now`, ms since 1970), its time zone and what is on the screen, and gets a new
//! state and a list of events back. The same input always gives the same answer.
#![forbid(unsafe_code)]

pub mod call;
pub mod counts;
pub mod diary;
pub mod engine;
pub mod history;
pub mod js;
mod letters;
pub mod matching;
pub mod moments;
pub mod raw;
pub mod recent;
pub mod shield;
mod sites;
pub mod timeline;
pub mod title;
pub mod today;
pub mod tone;
pub mod types;
pub mod watch;
pub mod zone;

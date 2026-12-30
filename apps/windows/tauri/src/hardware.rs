//! Runs blocking work off the main thread, one job at a time per device family.
//!
//! Tauri runs a plain `fn` command on the main thread, so a slow device freezes
//! every window. Commands that touch hardware, encode images or wait on the disk
//! are `async` and hand their work to one of these queues instead. Jobs in a
//! queue run in the order they were started.

use pane_core::{Error, Result};
use tauri::async_runtime::{spawn_blocking, Mutex};

pub static AUDIO: Queue = Queue::new();
pub static CAPTURE: Queue = Queue::new();
pub static LIGHTS: Queue = Queue::new();
pub static MONITORS: Queue = Queue::new();
pub static SYSTEM: Queue = Queue::new();

pub struct Queue(Mutex<()>);

impl Queue {
    const fn new() -> Self {
        Self(Mutex::const_new(()))
    }

    /// Wait for earlier jobs, then run `job` on a background thread. A job must
    /// not wait on its own queue.
    pub async fn run<T: Send + 'static>(
        &self,
        job: impl FnOnce() -> Result<T> + Send + 'static,
    ) -> Result<T> {
        let _turn = self.0.lock().await;

        spawn_blocking(job).await.map_err(Error::failed)?
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::thread;
    use std::time::Duration;
    use tauri::async_runtime::{block_on, spawn};

    #[test]
    fn runs_jobs_off_the_calling_thread() {
        let queue = Queue::new();
        let job_thread = block_on(queue.run(|| Ok(thread::current().id()))).unwrap();

        assert_ne!(job_thread, thread::current().id());
    }

    #[test]
    fn runs_one_job_at_a_time() {
        static QUEUE: Queue = Queue::new();
        static BUSY: std::sync::Mutex<()> = std::sync::Mutex::new(());

        let jobs: Vec<_> = (0..4)
            .map(|_| {
                spawn(QUEUE.run(|| {
                    let _alone = BUSY.try_lock().map_err(Error::failed)?;
                    thread::sleep(Duration::from_millis(5));
                    Ok(())
                }))
            })
            .collect();

        for job in jobs {
            assert_eq!(block_on(job).unwrap(), Ok(()));
        }
    }

    #[test]
    fn a_panicking_job_does_not_block_the_queue() {
        let queue = Queue::new();

        assert!(block_on(queue.run::<()>(|| panic!("device driver"))).is_err());
        assert_eq!(block_on(queue.run(|| Ok(1))), Ok(1));
    }
}

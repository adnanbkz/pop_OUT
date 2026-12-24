//! macOS' notifications. They need the user's permission, and that this is a real app: a folder
//! ending in .app with at least a signature made on the spot. If anything is missing, the answer is
//! that there are none, and the pet speaks.
use super::{after, check_abilities, lock, on_main, tell};
use crate::rules::Shown;
use crate::{Notice, NOTICE_OPEN};
use block2::{DynBlock, RcBlock};
use objc2::rc::{autoreleasepool, Retained};
use objc2::runtime::{NSObjectProtocol, ProtocolObject};
use objc2::{define_class, msg_send, AllocAnyThread, Message};
use objc2_foundation::{NSArray, NSBundle, NSObject, NSSet, NSString};
use objc2_user_notifications::{
    UNAlertStyle, UNAuthorizationOptions, UNAuthorizationStatus, UNMutableNotificationContent,
    UNNotification, UNNotificationAction, UNNotificationActionOptions, UNNotificationCategory,
    UNNotificationCategoryOptions, UNNotificationDefaultActionIdentifier,
    UNNotificationDismissActionIdentifier, UNNotificationPresentationOptions,
    UNNotificationRequest, UNNotificationResponse, UNNotificationSetting, UNNotificationSettings,
    UNNotificationSound, UNUserNotificationCenter, UNUserNotificationCenterDelegate,
};
use std::collections::BTreeMap;
use std::ptr::NonNull;
use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::Mutex;

// What the user said, as far as we know.
const NOT_KNOWN: u8 = 0;
const NEVER_ASKED: u8 = 1;
const ASKING: u8 = 2;
const NO: u8 = 3;
const YES: u8 = 4;
static ANSWER: AtomicU8 = AtomicU8::new(NOT_KNOWN);

pub(super) fn are_allowed() -> bool {
    ANSWER.load(Ordering::Relaxed) == YES
}

type OnClick = Box<dyn Fn(&str) + Send>;

static SHOWN: Mutex<Shown<OnClick>> = Mutex::new(Shown::new());

type Buttons = Vec<(String, String)>;

/// The buttons of the last notification with each tag. macOS wants them told apart from it and
/// before it, all of them together.
static BUTTONS: Mutex<BTreeMap<String, Buttons>> = Mutex::new(BTreeMap::new());

/// None outside an app: there, just asking for it ends the program.
fn center() -> Option<Retained<UNUserNotificationCenter>> {
    let app = NSBundle::mainBundle();
    let is_app = app.bundleIdentifier().is_some() && app.bundlePath().to_string().ends_with(".app");
    is_app.then(UNUserNotificationCenter::currentNotificationCenter)
}

/// Once, on the main thread, when the app starts.
pub(super) fn start() {
    let Some(center) = center() else {
        ANSWER.store(NO, Ordering::Relaxed);
        return;
    };
    // SAFETY: `init` of NSObject.
    let clicks: Retained<Clicks> = unsafe { msg_send![Clicks::alloc(), init] };
    center.setDelegate(Some(ProtocolObject::from_ref(&*clicks)));
    // The centre does not hold it.
    std::mem::forget(clicks);
    // If the app ended badly, its last ones are still there, and they name apps.
    center.removeAllDeliveredNotifications();
    ask_if_allowed();
}

/// Reads what the user said. Nothing is shown to them.
pub(super) fn ask_if_allowed() {
    let Some(center) = center() else {
        return;
    };
    let read = RcBlock::new(|settings: NonNull<UNNotificationSettings>| {
        // SAFETY: macOS gives the settings, and they last as long as this call.
        let settings = unsafe { settings.as_ref() };
        let status = settings.authorizationStatus();
        // With them allowed but silent in a list nobody opens, the pet is better.
        let seen = settings.alertSetting() == UNNotificationSetting::Enabled
            && settings.alertStyle() != UNAlertStyle::None;
        let answer = match status {
            UNAuthorizationStatus::NotDetermined => NEVER_ASKED,
            UNAuthorizationStatus::Authorized | UNAuthorizationStatus::Provisional if seen => YES,
            _ => NO,
        };
        ANSWER.store(answer, Ordering::Relaxed);
        check_abilities();
    });
    center.getNotificationSettingsWithCompletionHandler(&read);
}

/// macOS asks the user whether pop_OUT can send notifications. Once they answer, it never asks again.
fn ask_the_user() {
    let Some(center) = center() else {
        return;
    };
    let answered = RcBlock::new(|_, _| ask_if_allowed());
    center.requestAuthorizationWithOptions_completionHandler(
        UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound,
        &answered,
    );
}

/// Shows a notification. `on_click` gets the first half of the pressed button, or [`NOTICE_OPEN`].
/// False if macOS will not show it. The first time it is false too, because macOS is asking the
/// user for permission: at that moment they can see what it is for.
pub fn show_notice(notice: &Notice, on_click: impl Fn(&str) + Send + 'static) -> bool {
    let first_time = ANSWER
        .compare_exchange(NEVER_ASKED, ASKING, Ordering::Relaxed, Ordering::Relaxed)
        .is_ok();
    if first_time {
        on_main(ask_the_user);
    }
    if !are_allowed() {
        return false;
    }
    let number = lock(&SHOWN).put(&notice.tag, Box::new(on_click));
    let tag = notice.tag.clone();
    after(notice.seconds as f64, move || {
        let is_this_one = lock(&SHOWN).is_wanted(&tag, number);
        if is_this_one {
            remove_notice(&tag);
        }
    });
    let notice = notice.clone();
    on_main(move || send(&notice, number));
    true
}

/// Takes away the notification with this tag, if it is still there.
pub fn remove_notice(tag: &str) {
    let was_there = lock(&SHOWN).take(tag).is_some();
    if !was_there {
        return;
    }
    let tag = tag.to_string();
    on_main(move || {
        if let Some(center) = center() {
            take_away(&center, &tag);
        }
    });
}

/// Also one that macOS has taken and not shown yet.
fn take_away(center: &UNUserNotificationCenter, tag: &str) {
    let tags = NSArray::from_retained_slice(&[NSString::from_str(tag)]);
    center.removePendingNotificationRequestsWithIdentifiers(&tags);
    center.removeDeliveredNotificationsWithIdentifiers(&tags);
}

fn send(notice: &Notice, number: u64) {
    let Some(center) = center() else {
        return;
    };
    let tag = NSString::from_str(&notice.tag);
    let content = UNMutableNotificationContent::new();
    content.setTitle(&NSString::from_str(&notice.title));
    content.setBody(&NSString::from_str(&notice.text));
    if !notice.silent {
        content.setSound(Some(&UNNotificationSound::defaultSound()));
    }
    if !notice.buttons.is_empty() {
        content.setCategoryIdentifier(&tag);
    }
    let request =
        UNNotificationRequest::requestWithIdentifier_content_trigger(&tag, &content, None);
    let before = lock(&BUTTONS).insert(notice.tag.clone(), notice.buttons.clone());
    if before.as_ref() == Some(&notice.buttons) || notice.buttons.is_empty() {
        deliver(&center, &request, &notice.tag, number);
        return;
    }
    center.setNotificationCategories(&categories());
    // They are not there yet when that call comes back. macOS answers in order: once it says which
    // ones it has, it has these.
    let (and_then, tag) = (center.clone(), notice.tag.clone());
    let ready = RcBlock::new(move |_| deliver(&and_then, &request, &tag, number));
    center.getNotificationCategoriesWithCompletionHandler(&ready);
}

fn deliver(
    center: &UNUserNotificationCenter,
    request: &UNNotificationRequest,
    tag: &str,
    number: u64,
) {
    // Taken away while macOS learnt its buttons, or there is a newer one, which brings itself.
    let is_wanted = lock(&SHOWN).is_wanted(tag, number);
    if !is_wanted {
        return;
    }
    let (and_then, tag) = (center.retain(), tag.to_string());
    let done = RcBlock::new(move |_| {
        // Or taken away while macOS was putting it up: there was nothing to take then.
        let is_wanted = lock(&SHOWN).has(&tag);
        if !is_wanted {
            take_away(&and_then, &tag);
        }
        // The user may have changed their mind in System Settings since we last looked. This one is
        // lost then, and the pet says the next.
        ask_if_allowed();
    });
    center.addNotificationRequest_withCompletionHandler(request, Some(&done));
}

fn categories() -> Retained<NSSet<UNNotificationCategory>> {
    let buttons = lock(&BUTTONS);
    let all: Vec<_> = buttons
        .iter()
        .map(|(tag, buttons)| {
            let actions: Vec<_> = buttons
                .iter()
                .map(|(id, label)| {
                    UNNotificationAction::actionWithIdentifier_title_options(
                        &NSString::from_str(id),
                        &NSString::from_str(label),
                        UNNotificationActionOptions::empty(),
                    )
                })
                .collect();
            UNNotificationCategory::categoryWithIdentifier_actions_intentIdentifiers_options(
                &NSString::from_str(tag),
                &NSArray::from_retained_slice(&actions),
                &NSArray::new(),
                UNNotificationCategoryOptions::empty(),
            )
        })
        .collect();
    NSSet::from_retained_slice(&all)
}

define_class!(
    // SAFETY: NSObject asks nothing of those who inherit from it, and there is no Drop here.
    #[unsafe(super(NSObject))]
    #[name = "PopOutNotices"]
    struct Clicks;

    // SAFETY: nothing to promise.
    unsafe impl NSObjectProtocol for Clicks {}

    // SAFETY: the types are the ones Apple writes for each method.
    unsafe impl UNUserNotificationCenterDelegate for Clicks {
        /// Also when pop_OUT is the app in front. Without this macOS keeps it for itself.
        #[unsafe(method(userNotificationCenter:willPresentNotification:withCompletionHandler:))]
        fn about_to_show(
            &self,
            _center: &UNUserNotificationCenter,
            _notification: &UNNotification,
            answer: &DynBlock<dyn Fn(UNNotificationPresentationOptions)>,
        ) {
            answer.call((UNNotificationPresentationOptions::Banner
                | UNNotificationPresentationOptions::List
                | UNNotificationPresentationOptions::Sound,));
        }

        #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
        fn pressed(
            &self,
            _center: &UNUserNotificationCenter,
            response: &UNNotificationResponse,
            done: &DynBlock<dyn Fn()>,
        ) {
            autoreleasepool(|_| {
                let tag = response.notification().request().identifier().to_string();
                pressed(&tag, &response.actionIdentifier());
            });
            done.call(());
        }
    }
);

fn pressed(tag: &str, button: &NSString) {
    // Pressing it takes it away.
    let on_click = lock(&SHOWN).take(tag);
    // SAFETY: names macOS gives; they never change.
    let (itself, dismissed) = unsafe {
        (
            UNNotificationDefaultActionIdentifier,
            UNNotificationDismissActionIdentifier,
        )
    };
    let Some(on_click) = on_click.filter(|_| button != dismissed) else {
        return;
    };
    let answer = if button == itself {
        NOTICE_OPEN.to_string()
    } else {
        button.to_string()
    };
    tell(move || on_click(&answer));
}

/// Only on a Mac.
#[cfg(test)]
mod tests {
    use super::*;
    use objc2::ClassType;

    #[test]
    fn outside_an_app_there_are_no_notifications_and_nothing_breaks() {
        // A test is a program alone, not a folder ending in .app.
        assert!(center().is_none());
        start();
        let notice = Notice {
            tag: "nudge".into(),
            title: "Mochi".into(),
            text: "Back to it?".into(),
            buttons: vec![("back".into(), "Back".into())],
            silent: true,
            seconds: 1,
        };
        assert!(!show_notice(&notice, |_| ()));
        remove_notice("nudge");
    }

    #[test]
    fn macos_takes_the_object_that_hears_the_clicks() {
        assert_eq!(Clicks::class().name(), c"PopOutNotices");
        assert_eq!(categories().len(), 0);
    }
}

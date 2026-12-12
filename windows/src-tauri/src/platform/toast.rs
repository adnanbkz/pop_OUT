// Windows notifications through WinRT (the `windows` crate, already part of Tauri's own build).
// A toast only works for an installed app: the installer's Start menu shortcut carries the app id
// Windows shows it under. Run any other way (portable, dev build), or with notifications turned
// off for pop_OUT, `show` returns false and the pet speaks instead.
use std::collections::HashMap;
use std::sync::Mutex;
use windows::core::{IInspectable, Interface, Ref, HSTRING};
use windows::Data::Xml::Dom::XmlDocument;
use windows::Foundation::TypedEventHandler;
use windows::UI::Notifications::{
    NotificationSetting, ToastActivatedEventArgs, ToastNotification, ToastNotificationManager,
};

const GROUP: &str = "pop_out";

/// The toast on screen per tag, kept so its button handler lives as long as it does.
static SHOWN: Mutex<Option<HashMap<String, ToastNotification>>> = Mutex::new(None);

/// Show a toast (replacing any with the same tag). `on_click` gets the button's arguments.
pub fn show<F>(app_id: &str, tag: &str, xml: &str, on_click: F) -> bool
where
    F: Fn(String) + Send + 'static,
{
    show_inner(app_id, tag, xml, on_click).unwrap_or(false)
}

fn show_inner<F>(app_id: &str, tag: &str, xml: &str, on_click: F) -> windows::core::Result<bool>
where
    F: Fn(String) + Send + 'static,
{
    let notifier = ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(app_id))?;
    if notifier.Setting()? != NotificationSetting::Enabled {
        return Ok(false);
    }
    let doc = XmlDocument::new()?;
    doc.LoadXml(&HSTRING::from(xml))?;
    let toast = ToastNotification::CreateToastNotification(&doc)?;
    toast.SetTag(&HSTRING::from(tag))?;
    toast.SetGroup(&HSTRING::from(GROUP))?;
    toast.Activated(&TypedEventHandler::<ToastNotification, IInspectable>::new(
        move |_, args: Ref<IInspectable>| {
            if let Some(args) = args.as_ref() {
                if let Ok(activated) = args.cast::<ToastActivatedEventArgs>() {
                    on_click(activated.Arguments()?.to_string());
                }
            }
            Ok(())
        },
    ))?;
    notifier.Show(&toast)?;
    if let Ok(mut shown) = SHOWN.lock() {
        shown.get_or_insert_with(HashMap::new).insert(tag.to_string(), toast);
    }
    Ok(true)
}

/// Take a toast away (answered in the app, or no longer true), from the screen and Action Center.
pub fn remove(app_id: &str, tag: &str) {
    if let Ok(mut shown) = SHOWN.lock() {
        if let Some(map) = shown.as_mut() {
            map.remove(tag);
        }
    }
    if let Ok(history) = ToastNotificationManager::History() {
        let _ = history.RemoveGroupedTagWithId(
            &HSTRING::from(tag),
            &HSTRING::from(GROUP),
            &HSTRING::from(app_id),
        );
    }
}

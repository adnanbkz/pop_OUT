//! The process that draws the pages.
use objc2::rc::Retained;
use objc2::runtime::NSObjectProtocol;
use objc2::{msg_send, sel, MainThreadMarker};
use objc2_web_kit::{WKWebView, WKWebViewConfiguration};
use std::ffi::c_void;

/// What to make another page with, so that it lives in the process of `page` and not in one of its own.
///
/// Two processes that begin to draw at the same moment open the same two files of macOS (what the
/// graphics card has already prepared), each waits for the other to let go, and once in a hundred
/// times the wait never ends: the window stays blank until pop_OUT is closed. With one process there
/// is nobody to wait for, and it takes less memory. None where macOS cannot do it any more: then each
/// page has its own process, as it comes.
///
/// # Safety
///
/// `page` is a WKWebView, made by Tauri, or null.
pub unsafe fn page_beside(page: *mut c_void) -> Option<Retained<WKWebViewConfiguration>> {
    let main = MainThreadMarker::new()?;
    // SAFETY: the caller says that it is a page.
    let page = unsafe { Retained::retain(page.cast::<WKWebView>()) }?;
    // SAFETY: on the main thread, as it has to be.
    let (of_page, with) = unsafe { (page.configuration(), WKWebViewConfiguration::new(main)) };
    // Apple uses it for the windows a page opens. It is not in its documentation.
    if !with.respondsToSelector(sel!(_setRelatedWebView:)) {
        return None;
    }
    // SAFETY: it takes a WKWebView and gives nothing, and it was just seen to exist.
    let _: () = unsafe { msg_send![&with, _setRelatedWebView: &*page] };
    share(&with, &of_page).then_some(with)
}

/// Two pages of one process have to have the same pool and the same store. If not, macOS closes the app
/// when the second one opens, and nothing here could stop it: so it is looked at before. macOS 26 shares
/// the pool by itself, and 15 does not.
#[allow(deprecated)] // The pools: Apple says that they do nothing any more, but it still compares them.
fn share(with: &WKWebViewConfiguration, of_page: &WKWebViewConfiguration) -> bool {
    // SAFETY: on the main thread, with two settings that nobody else has.
    unsafe {
        with.setProcessPool(&of_page.processPool());
        with.setWebsiteDataStore(&of_page.websiteDataStore());
        with.processPool() == of_page.processPool()
            && with.websiteDataStore() == of_page.websiteDataStore()
    }
}

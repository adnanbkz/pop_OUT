import Foundation

/// Where the whole privacy policy is. It is only a link for the person's browser: pop_OUT never goes online.
public enum PrivacyPolicy {
    private static let page = "https://github.com/adnanbkz/pop_OUT/blob/main/docs/PRIVACY.md"

    /// The policy is in English and in Spanish, on the same page.
    public static func address(for lang: Lang) -> URL {
        URL(string: lang == .es ? page + "#pol%C3%ADtica-de-privacidad" : page)!
    }
}

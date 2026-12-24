//! The words of the menu at the top of the screen, as Apple writes them in each language. The rest
//! of the app's texts are in windows/src/shared/i18n; these are needed before the window has loaded.

#[derive(Debug, PartialEq, Eq)]
pub struct MenuWords {
    pub about: &'static str,
    pub hide: &'static str,
    pub hide_others: &'static str,
    pub show_all: &'static str,
    pub quit: &'static str,
    pub edit: &'static str,
    pub undo: &'static str,
    pub redo: &'static str,
    pub cut: &'static str,
    pub copy: &'static str,
    pub paste: &'static str,
    pub select_all: &'static str,
    pub window: &'static str,
    pub minimize: &'static str,
    pub close: &'static str,
}

const EN: MenuWords = MenuWords {
    about: "About pop_OUT",
    hide: "Hide pop_OUT",
    hide_others: "Hide Others",
    show_all: "Show All",
    quit: "Quit pop_OUT",
    edit: "Edit",
    undo: "Undo",
    redo: "Redo",
    cut: "Cut",
    copy: "Copy",
    paste: "Paste",
    select_all: "Select All",
    window: "Window",
    minimize: "Minimize",
    close: "Close",
};

const ES: MenuWords = MenuWords {
    about: "Acerca de pop_OUT",
    hide: "Ocultar pop_OUT",
    hide_others: "Ocultar otros",
    show_all: "Mostrar todo",
    quit: "Salir de pop_OUT",
    edit: "Edición",
    undo: "Deshacer",
    redo: "Rehacer",
    cut: "Cortar",
    copy: "Copiar",
    paste: "Pegar",
    select_all: "Seleccionar todo",
    window: "Ventana",
    minimize: "Minimizar",
    close: "Cerrar",
};

const FR: MenuWords = MenuWords {
    about: "À propos de pop_OUT",
    hide: "Masquer pop_OUT",
    hide_others: "Masquer les autres",
    show_all: "Tout afficher",
    quit: "Quitter pop_OUT",
    edit: "Édition",
    undo: "Annuler",
    redo: "Rétablir",
    cut: "Couper",
    copy: "Copier",
    paste: "Coller",
    select_all: "Tout sélectionner",
    window: "Fenêtre",
    minimize: "Réduire",
    close: "Fermer",
};

const ZH: MenuWords = MenuWords {
    about: "关于 pop_OUT",
    hide: "隐藏 pop_OUT",
    hide_others: "隐藏其他",
    show_all: "全部显示",
    quit: "退出 pop_OUT",
    edit: "编辑",
    undo: "撤销",
    redo: "重做",
    cut: "剪切",
    copy: "拷贝",
    paste: "粘贴",
    select_all: "全选",
    window: "窗口",
    minimize: "最小化",
    close: "关闭",
};

const AR: MenuWords = MenuWords {
    about: "حول pop_OUT",
    hide: "إخفاء pop_OUT",
    hide_others: "إخفاء الآخرين",
    show_all: "إظهار الكل",
    quit: "إنهاء pop_OUT",
    edit: "تحرير",
    undo: "تراجع",
    redo: "إعادة",
    cut: "قص",
    copy: "نسخ",
    paste: "لصق",
    select_all: "تحديد الكل",
    window: "نافذة",
    minimize: "تصغير",
    close: "إغلاق",
};

/// In the first of these languages we have ("es-MX", "zh-Hans-CN"), or in English.
pub fn first_known<S: AsRef<str>>(languages: impl IntoIterator<Item = S>) -> &'static MenuWords {
    languages
        .into_iter()
        .find_map(|language| in_language(language.as_ref()))
        .unwrap_or(&EN)
}

fn in_language(language: &str) -> Option<&'static MenuWords> {
    let base = language.split(['-', '_']).next().unwrap_or_default();
    match base.to_lowercase().as_str() {
        "en" => Some(&EN),
        "es" => Some(&ES),
        "fr" => Some(&FR),
        "zh" => Some(&ZH),
        "ar" => Some(&AR),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_language_chosen_in_pop_out_comes_before_the_ones_of_the_mac() {
        assert_eq!(
            first_known(["fr", "es-ES", "en-US"]).quit,
            "Quitter pop_OUT"
        );
        assert_eq!(first_known(["de-DE", "es-MX"]), &ES);
        assert_eq!(first_known(["zh-Hans-CN"]), &ZH);
        assert_eq!(first_known(["AR_EG"]), &AR);
        assert_eq!(first_known(["de-DE"]), &EN);
        assert_eq!(first_known::<&str>([]), &EN);
    }

    #[test]
    fn what_is_about_the_app_names_it() {
        for words in [&EN, &ES, &FR, &ZH, &AR] {
            for text in [words.about, words.hide, words.quit] {
                assert!(text.contains("pop_OUT"), "{text}");
            }
        }
    }
}

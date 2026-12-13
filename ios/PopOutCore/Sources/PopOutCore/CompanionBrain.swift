import Foundation

public enum CompanionBrain {

    public enum EventKind: CaseIterable, Sendable {
        case gentle
        case firm
        case blocked
        case milestone
        case done
        case pat
    }

    public struct Line: Equatable, Sendable {
        public let mood: Mood
        public let title: String
        public let body: String

        public init(mood: Mood, title: String, body: String) {
            self.mood = mood
            self.title = title
            self.body = body
        }
    }

    private static let titles: [Lang: [EventKind: String]] = [
        .en: [
            .gentle: "Hey — drifting?",
            .firm: "Focus check",
            .blocked: "Shield stepped in",
            .milestone: "{pct}% done",
            .done: "Goal reached",
            .pat: "{pet} purrs"
        ],
        .es: [
            .gentle: "Ey, ¿te desvías?",
            .firm: "Vuelta al foco",
            .blocked: "Escudo activado",
            .milestone: "{pct}% completado",
            .done: "Objetivo logrado",
            .pat: "{pet} feliz"
        ],
        .zh: [
            .gentle: "稍微分心啦？",
            .firm: "专注提醒",
            .blocked: "护盾已拦截",
            .milestone: "已完成 {pct}%",
            .done: "目标达成",
            .pat: "{pet} 很开心"
        ],
        .ar: [
            .gentle: "هل تشتت قليلاً؟",
            .firm: "تذكير بالتركيز",
            .blocked: "الدرع تدخّل",
            .milestone: "أنجزت {pct}%",
            .done: "تحقق الهدف",
            .pat: "{pet} سعيد"
        ],
        .fr: [
            .gentle: "Petite dérive ?",
            .firm: "Cap sur le focus",
            .blocked: "Bouclier activé",
            .milestone: "{pct}% atteint",
            .done: "Objectif atteint",
            .pat: "{pet} ronronne"
        ]
    ]

    private static let bodies: [Lang: [EventKind: [String]]] = [
        .en: [
            .gentle: ["{app} can wait. Back to {task}?", "Quick glance at {app} — ready to return to {task}?"],
            .firm: ["Protect your momentum on {task}.", "Close {app} and lock back into {task}."],
            .blocked: ["Shield held the door against {app}.", "Blocked {app} to protect {task}."],
            .milestone: ["{mins}m locked in on {task}. Keep rolling.", "Strong rhythm — {pct}% complete."],
            .done: ["You put in {mins}m on {task}. Well earned.", "Clean {mins}m focus block complete."],
            .pat: ["Right here with you.", "Let's crush {task}."]
        ],
        .es: [
            .gentle: ["{app} puede esperar. ¿Volvemos a {task}?", "Un vistazo rápido a {app}, ¿seguimos con {task}?"],
            .firm: ["Cuida tu ritmo en {task}.", "Cierra {app} y vuelve a {task}."],
            .blocked: ["El escudo frenó {app} a tiempo.", "Bloqueé {app} para mantenerte en {task}."],
            .milestone: ["{mins}m sólidos en {task}. Sigue así.", "Gran ritmo: {pct}% completado."],
            .done: ["{mins}m logrados en {task}. Gran trabajo.", "Sesión limpia de {mins}m completada."],
            .pat: ["Aquí contigo todo el bloque.", "Vamos a por {task}."]
        ],
        .zh: [
            .gentle: ["{app} 等会儿再看，回到 {task} 吧？", "先放下 {app}，继续 {task}。"],
            .firm: ["守住 {task} 的节奏。", "关掉 {app}，回到 {task}。"],
            .blocked: ["护盾帮你挡住了 {app}。", "已屏蔽 {app}，安心继续 {task}。"],
            .milestone: ["已在 {task} 专注 {mins} 分钟，保持状态。", "节奏很稳，已完成 {pct}%。"],
            .done: ["你在 {task} 专注了 {mins} 分钟，太棒了。", "顺利完成 {mins} 分钟专注。"],
            .pat: ["一直陪着你专注。", "一起拿下 {task}。"]
        ],
        .ar: [
            .gentle: ["يمكن لـ {app} الانتظار. نعود إلى {task}؟", "نظرة سريعة على {app} — لنرجع إلى {task}."],
            .firm: ["حافظ على إيقاعك في {task}.", "أغلق {app} وعد إلى {task}."],
            .blocked: ["أوقف الدرع {app} في الوقت المناسب.", "تم حظر {app} للحفاظ على تركيزك في {task}."],
            .milestone: ["{mins} دقيقة متواصلة في {task}. استمر.", "إيقاع رائع — أنجزت {pct}%."],
            .done: ["أكملت {mins} دقيقة في {task}. عمل رائع.", "انتهت جلسة {mins} دقيقة بنجاح."],
            .pat: ["أنا هنا معك طوال الجلسة.", "لننجز {task} معاً."]
        ],
        .fr: [
            .gentle: ["{app} peut attendre. Retour sur {task} ?", "Un rapide coup d'œil à {app} — on reprend {task} ?"],
            .firm: ["Protégez votre élan sur {task}.", "Fermez {app} et revenez sur {task}."],
            .blocked: ["Le bouclier a arrêté {app}.", "{app} bloqué pour rester sur {task}."],
            .milestone: ["{mins} min sur {task}. Continuez ainsi.", "Bon rythme : {pct}% atteint."],
            .done: ["{mins} min accomplies sur {task}. Bravo.", "Session de {mins} min terminée proprement."],
            .pat: ["Toujours là avec vous.", "On avance sur {task}."]
        ]
    ]

    public static func react(
        lang: Lang,
        kind: EventKind,
        app: String = "",
        task: String = "",
        mins: Int = 0,
        pct: Int = 0,
        pet: String = "Pip",
        variantSeed: Int = 0
    ) -> Line {
        let mood: Mood
        switch kind {
        case .gentle: mood = .alert
        case .firm, .blocked: mood = .annoyed
        case .pat: mood = .happy
        case .milestone, .done: mood = .celebrate
        }

        let cleanTask = task.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            ? I18n.t(lang, "nav_focus")
            : task.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedApp = app.trimmingCharacters(in: .whitespacesAndNewlines)
        let appFallback = I18n.t(lang, "nudge_app_fallback")
        let cleanApp = trimmedApp.isEmpty ? appFallback : trimmedApp

        let rawTitle = titles[lang]?[kind] ?? titles[.en]![kind]!
        let pool = bodies[lang]?[kind] ?? bodies[.en]![kind]!
        let idx = ((variantSeed % pool.count) + pool.count) % pool.count
        let rawBody = pool[idx]

        func fill(_ template: String) -> String {
            let filled = template
                .replacingOccurrences(of: "{app}", with: cleanApp)
                .replacingOccurrences(of: "{task}", with: cleanTask)
                .replacingOccurrences(of: "{mins}", with: String(mins))
                .replacingOccurrences(of: "{pct}", with: String(pct))
                .replacingOccurrences(of: "{pet}", with: pet)
            // The fallback ("that app") is lowercase so it reads well mid-sentence;
            // capitalize it when a line starts with it. Real app names are left as typed.
            guard trimmedApp.isEmpty, filled.hasPrefix(appFallback) else { return filled }
            return filled.prefix(1).uppercased() + filled.dropFirst()
        }

        return Line(mood: mood, title: fill(rawTitle), body: fill(rawBody))
    }
}

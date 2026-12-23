package io.github.adnanbkz.popout.core

import io.github.adnanbkz.popout.model.Lang
import io.github.adnanbkz.popout.model.Mood

object CompanionBrain {

    enum class EventKind {
        GENTLE,
        FIRM,
        REPEAT,
        BLOCKED,
        BACK,
        BREAK_OVER,
        MILESTONE,
        DONE,
        PAT,
        TEST
    }

    data class Line(
        val mood: Mood,
        val title: String,
        val body: String
    )

    private val titles: Map<Lang, Map<EventKind, String>> = mapOf(
        Lang.EN to mapOf(
            EventKind.GENTLE to "Hey — drifting?",
            EventKind.FIRM to "Focus check",
            EventKind.REPEAT to "Still on {app}",
            EventKind.BLOCKED to "Shield stepped in",
            EventKind.BACK to "Welcome back",
            EventKind.BREAK_OVER to "Break's over",
            EventKind.MILESTONE to "{pct}% done",
            EventKind.DONE to "Goal reached",
            EventKind.PAT to "{pet} purrs",
            EventKind.TEST to "{pet} is ready"
        ),
        Lang.ES to mapOf(
            EventKind.GENTLE to "Ey, ¿te desvías?",
            EventKind.FIRM to "Vuelta al foco",
            EventKind.REPEAT to "Sigues en {app}",
            EventKind.BLOCKED to "Escudo activado",
            EventKind.BACK to "De vuelta",
            EventKind.BREAK_OVER to "Se acabó la pausa",
            EventKind.MILESTONE to "{pct}% completado",
            EventKind.DONE to "Objetivo logrado",
            EventKind.PAT to "{pet} feliz",
            EventKind.TEST to "{pet} listo"
        ),
        Lang.ZH to mapOf(
            EventKind.GENTLE to "稍微分心啦？",
            EventKind.FIRM to "专注提醒",
            EventKind.REPEAT to "还在 {app}",
            EventKind.BLOCKED to "护盾已拦截",
            EventKind.BACK to "欢迎回来",
            EventKind.BREAK_OVER to "休息结束",
            EventKind.MILESTONE to "已完成 {pct}%",
            EventKind.DONE to "目标达成",
            EventKind.PAT to "{pet} 很开心",
            EventKind.TEST to "{pet} 已就绪"
        ),
        Lang.AR to mapOf(
            EventKind.GENTLE to "هل تشتت قليلاً؟",
            EventKind.FIRM to "تذكير بالتركيز",
            EventKind.REPEAT to "ما زلت في {app}",
            EventKind.BLOCKED to "الدرع تدخّل",
            EventKind.BACK to "أهلاً بعودتك",
            EventKind.BREAK_OVER to "انتهت الاستراحة",
            EventKind.MILESTONE to "أنجزت {pct}%",
            EventKind.DONE to "تحقق الهدف",
            EventKind.PAT to "{pet} سعيد",
            EventKind.TEST to "{pet} جاهز"
        ),
        Lang.FR to mapOf(
            EventKind.GENTLE to "Petite dérive ?",
            EventKind.FIRM to "Cap sur le focus",
            EventKind.REPEAT to "Toujours sur {app}",
            EventKind.BLOCKED to "Bouclier activé",
            EventKind.BACK to "Bon retour",
            EventKind.BREAK_OVER to "Pause terminée",
            EventKind.MILESTONE to "{pct}% atteint",
            EventKind.DONE to "Objectif atteint",
            EventKind.PAT to "{pet} ronronne",
            EventKind.TEST to "{pet} est prêt"
        )
    )

    private val bodies: Map<Lang, Map<EventKind, List<String>>> = mapOf(
        Lang.EN to mapOf(
            EventKind.GENTLE to listOf(
                "{app} can wait. Back to {task}?",
                "Quick glance at {app} — ready to return to {task}?"
            ),
            EventKind.FIRM to listOf(
                "You planned to focus on {task}. Let's leave {app}.",
                "Protect your momentum — close {app} and finish {task}."
            ),
            EventKind.REPEAT to listOf(
                "Take a 5m break if needed, or jump back to {task}.",
                "{app} is eating your focus block."
            ),
            EventKind.BLOCKED to listOf(
                "Blocked {app} so you stay locked on {task}.",
                "Shield held the door against {app}."
            ),
            EventKind.BACK to listOf(
                "Nice save. {mins}m focused so far.",
                "Back in flow on {task}."
            ),
            EventKind.BREAK_OVER to listOf(
                "Ready for {task}? {mins}m to go.",
                "Recharged? Let's get back to {task}."
            ),
            EventKind.MILESTONE to listOf(
                "{mins}m locked in on {task}. Keep rolling.",
                "Strong rhythm — {pct}% through your block."
            ),
            EventKind.DONE to listOf(
                "You put in {mins}m on {task}. Well earned.",
                "Clean {mins}m session complete."
            ),
            EventKind.PAT to listOf(
                "Right here with you.",
                "Let's crush {task}."
            ),
            EventKind.TEST to listOf(
                "Drag me anywhere on your screen.",
                "Tap to pat, double-tap to open pop_OUT."
            )
        ),
        Lang.ES to mapOf(
            EventKind.GENTLE to listOf(
                "{app} puede esperar. ¿Volvemos a {task}?",
                "Un vistazo rápido a {app}, ¿seguimos con {task}?"
            ),
            EventKind.FIRM to listOf(
                "Te propusiste avanzar con {task}. Dejemos {app}.",
                "Cuida tu ritmo: cierra {app} y vuelve a {task}."
            ),
            EventKind.REPEAT to listOf(
                "Toma una pausa de 5m si la necesitas o vuelve a {task}.",
                "{app} te está robando tu bloque de foco."
            ),
            EventKind.BLOCKED to listOf(
                "Bloqueé {app} para mantenerte en {task}.",
                "El escudo frenó {app} a tiempo."
            ),
            EventKind.BACK to listOf(
                "Bien recuperado. Llevas {mins}m enfocado.",
                "De nuevo en flujo con {task}."
            ),
            EventKind.BREAK_OVER to listOf(
                "¿Seguimos con {task}? Quedan {mins}m.",
                "¿Con energía de nuevo? Volvamos a {task}."
            ),
            EventKind.MILESTONE to listOf(
                "{mins}m sólidos en {task}. Sigue así.",
                "Gran ritmo: {pct}% de tu sesión completado."
            ),
            EventKind.DONE to listOf(
                "{mins}m logrados en {task}. Gran trabajo.",
                "Sesión limpia de {mins}m completada."
            ),
            EventKind.PAT to listOf(
                "Aquí contigo todo el bloque.",
                "Vamos a por {task}."
            ),
            EventKind.TEST to listOf(
                "Arrástrame a cualquier rincón de tu pantalla.",
                "Toca para acariciar, doble toque para abrir pop_OUT."
            )
        ),
        Lang.ZH to mapOf(
            EventKind.GENTLE to listOf(
                "{app} 等会儿再看，回到 {task} 吧？",
                "先放下 {app}，继续 {task}。"
            ),
            EventKind.FIRM to listOf(
                "现在是 {task} 的时间，离开 {app} 吧。",
                "守住节奏，关掉 {app} 继续 {task}。"
            ),
            EventKind.REPEAT to listOf(
                "累了可以休息 5 分钟，或者马上回到 {task}。",
                "{app} 正在消耗你的专注时间。"
            ),
            EventKind.BLOCKED to listOf(
                "已为你拦截 {app}，安心继续 {task}。",
                "护盾帮你挡住了 {app}。"
            ),
            EventKind.BACK to listOf(
                "干得好，已专注 {mins} 分钟。",
                "重新进入 {task} 的心流。"
            ),
            EventKind.BREAK_OVER to listOf(
                "准备好继续 {task} 了吗？还剩 {mins} 分钟。",
                "充好电了吗？回到 {task} 吧。"
            ),
            EventKind.MILESTONE to listOf(
                "已在 {task} 专注 {mins} 分钟，保持状态。",
                "节奏很稳，已完成 {pct}%。"
            ),
            EventKind.DONE to listOf(
                "你在 {task} 专注了 {mins} 分钟，太棒了。",
                "顺利完成 {mins} 分钟专注。"
            ),
            EventKind.PAT to listOf(
                "一直陪着你专注。",
                "一起拿下 {task}。"
            ),
            EventKind.TEST to listOf(
                "可以把我拖到屏幕任意位置。",
                "轻点摸摸我，双击打开 pop_OUT。"
            )
        ),
        Lang.AR to mapOf(
            EventKind.GENTLE to listOf(
                "يمكن لـ {app} الانتظار. نعود إلى {task}؟",
                "نظرة سريعة على {app} — لنرجع إلى {task}."
            ),
            EventKind.FIRM to listOf(
                "خصصت هذا الوقت لـ {task}. لنغادر {app}.",
                "حافظ على إيقاعك وأغلق {app}."
            ),
            EventKind.REPEAT to listOf(
                "خذ استراحة 5 دقائق أو ارجع فوراً إلى {task}.",
                "{app} يستهلك وقت تركيزك."
            ),
            EventKind.BLOCKED to listOf(
                "تم حظر {app} للحفاظ على تركيزك في {task}.",
                "أوقف الدرع تطبيق {app} في الوقت المناسب."
            ),
            EventKind.BACK to listOf(
                "عودة موفقة. {mins} دقيقة تركيز حتى الآن.",
                "عدت إلى التدفق في {task}."
            ),
            EventKind.BREAK_OVER to listOf(
                "هل نكمل {task}؟ بقي {mins} دقيقة.",
                "استعدت نشاطك؟ لنعد إلى {task}."
            ),
            EventKind.MILESTONE to listOf(
                "{mins} دقيقة متواصلة في {task}. استمر.",
                "إيقاع رائع — أنجزت {pct}%."
            ),
            EventKind.DONE to listOf(
                "أكملت {mins} دقيقة في {task}. عمل رائع.",
                "انتهت جلسة {mins} دقيقة بنجاح."
            ),
            EventKind.PAT to listOf(
                "أنا هنا معك طوال الجلسة.",
                "لننجز {task} معاً."
            ),
            EventKind.TEST to listOf(
                "اسحبني إلى أي مكان على الشاشة.",
                "اضغط لمداعبتي، واضغط مرتين لفتح pop_OUT."
            )
        ),
        Lang.FR to mapOf(
            EventKind.GENTLE to listOf(
                "{app} peut attendre. Retour sur {task} ?",
                "Un rapide coup d'œil à {app} — on reprend {task} ?"
            ),
            EventKind.FIRM to listOf(
                "Votre cap est {task}. Quittons {app}.",
                "Protégez votre élan : fermez {app}."
            ),
            EventKind.REPEAT to listOf(
                "Prenez 5 min de pause ou revenez sur {task}.",
                "{app} grignote votre session."
            ),
            EventKind.BLOCKED to listOf(
                "{app} bloqué pour rester sur {task}.",
                "Le bouclier a arrêté {app}."
            ),
            EventKind.BACK to listOf(
                "Bien repris. {mins} min de focus cumulées.",
                "De retour dans le flow sur {task}."
            ),
            EventKind.BREAK_OVER to listOf(
                "On reprend {task} ? Encore {mins} min.",
                "Rechargé ? Retour sur {task}."
            ),
            EventKind.MILESTONE to listOf(
                "{mins} min sur {task}. Continuez ainsi.",
                "Bon rythme : {pct}% de votre bloc."
            ),
            EventKind.DONE to listOf(
                "{mins} min accomplies sur {task}. Bravo.",
                "Session de {mins} min terminée proprement."
            ),
            EventKind.PAT to listOf(
                "Toujours là avec vous.",
                "On avance sur {task}."
            ),
            EventKind.TEST to listOf(
                "Glissez-moi n'importe où sur l'écran.",
                "Touchez pour caresser, double-tap pour ouvrir pop_OUT."
            )
        )
    )

    fun react(
        lang: Lang,
        kind: EventKind,
        app: String = "",
        task: String = "",
        mins: Int = 0,
        pct: Int = 0,
        pet: String = "Pip",
        variantSeed: Int = 0
    ): Line {
        val mood = when (kind) {
            EventKind.GENTLE -> Mood.ALERT
            EventKind.FIRM, EventKind.REPEAT, EventKind.BLOCKED -> Mood.ANNOYED
            EventKind.BACK, EventKind.BREAK_OVER, EventKind.PAT, EventKind.TEST -> Mood.HAPPY
            EventKind.MILESTONE, EventKind.DONE -> Mood.CELEBRATE
        }
        val cleanTask = task.trim().ifEmpty { I18n.t(lang, "nav_focus") }
        val cleanApp = app.trim().ifEmpty { "App" }
        val rawTitle = titles[lang]?.get(kind) ?: titles[Lang.EN]!![kind]!!
        val pool = bodies[lang]?.get(kind) ?: bodies[Lang.EN]!![kind]!!
        val rawBody = pool[Math.floorMod(variantSeed, pool.size)]

        fun fill(template: String): String = template
            .replace("{app}", cleanApp)
            .replace("{task}", cleanTask)
            .replace("{mins}", mins.toString())
            .replace("{pct}", pct.toString())
            .replace("{pet}", pet)

        return Line(mood = mood, title = fill(rawTitle), body = fill(rawBody))
    }
}

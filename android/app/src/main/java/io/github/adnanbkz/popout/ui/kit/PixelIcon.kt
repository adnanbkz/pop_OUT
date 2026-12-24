package io.github.adnanbkz.popout.ui.kit

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import io.github.adnanbkz.popout.core.pets.PetBook
import java.util.concurrent.ConcurrentHashMap

/** The icons in pets/atlas/icons.png, in the order they are drawn there (ICONS in windows/src/ui/dom.ts). */
enum class PixelIcon {
    HOME, PAW, SHIELD, DIARY, GEAR, PLAY, PAUSE, STOP, CUP, CHECK, CLOSE, MINUS,
    PLUS, SMALL, LARGE, SEARCH, SOUND, QUIET, LOCK, BELL, TRASH, PENCIL, BACK, NEXT,
    HEART, STAR, FLAME, MOON, SUN, APP, GLOBE, CLOCK, INFO, WARN, MENU, TREE;

    /** Arrows point the other way where people read from right to left. */
    val mirrored: Boolean get() = this == BACK || this == NEXT

    companion object {
        /** Squares on each side of an icon. */
        const val SIDE = 12
    }
}

/** The pictures the app is drawn with: small, decoded once and kept. */
object Art {
    private val pictures = ConcurrentHashMap<String, Bitmap>()

    fun icons(context: Context): Bitmap = picture(context, "icons.png")

    /** All the pets standing, [PetBook.facesPerRow] in each row. */
    fun faces(context: Context): Bitmap = picture(context, "faces.png")

    fun place(context: Context, name: String): Bitmap = picture(context, "place-$name.png")

    private fun picture(context: Context, name: String): Bitmap = pictures.getOrPut(name) {
        context.assets.open("${PetBook.FOLDER}/$name").use(BitmapFactory::decodeStream)
    }
}

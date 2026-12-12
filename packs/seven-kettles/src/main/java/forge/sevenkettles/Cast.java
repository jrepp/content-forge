package forge.sevenkettles;

import java.util.Locale;

/** Wire ordinals are part of the Minecraft 1.20.4 dojo entity schema. */
enum Cast {
    IDLE, WALK, DRINK, THROW, SIGNATURE, BREAK_WARD, HURT, DEATH, STILL_BELL, STITCH_DAWN, ASCEND;

    String key() {
        return name().toLowerCase(Locale.ROOT);
    }

    static Cast of(String key) {
        return valueOf(key.toUpperCase(Locale.ROOT));
    }
}

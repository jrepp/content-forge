package forge.sevenkettles;

enum Tier {
    REEDWIFE("reedwife", 26, 2.25f, "Traditional alchemy", "reed_wick", "", "Raised bottle"),
    TALLOW("tallow_aunt", 40, 2.4f, "Candle and fire magic", "cold_tallow", "snuffer", "Candles lean inward"),
    BRIAR("briar_midwife", 56, 2.35f, "Nature and root magic", "heart_knot", "unpicker", "The heart knot rises"),
    GLASS("glass_widow", 76, 2.2f, "Lunar illusion", "silvered_tear", "trueglass", "The real witch tips first"),
    BELL("bellweather", 104, 2.2f, "Blood ritual", "silent_tongue", "mute_bobbin", "Blood Cantor · second toll opens the clapper"),
    HOUSE("housewalker", 144, 2.65f, "Storm and hearth magic", "threshold_key", "hobble", "Second footprint grounds the storm"),
    MIDNIGHT("mother_midnight", 320, 7.2f, "Cosmic synthesis", "", "dawn_spindle", "Skim the wax");

    final String id;
    final int hp;
    final float height;
    final String school;
    final String harvest;
    final String counter;
    final String cue;

    Tier(String id, int hp, float height, String school, String harvest, String counter, String cue) {
        this.id = id;
        this.hp = hp;
        this.height = height;
        this.school = school;
        this.harvest = harvest;
        this.counter = counter;
        this.cue = cue;
    }

    String cue(int phase) {
        if (this != MIDNIGHT) return cue;
        return switch (phase) {
            case 1 -> "Still the bell";
            case 2 -> "Stitch the dawn";
            default -> cue;
        };
    }
}

package forge.sevenkettles;

/** Server tick state machine. Animation and presentation consume its transitions. */
final class EncounterFlow {
    static final int WARNING_TICK = 4;
    static final int COUNTER_TICK = 20;
    static final int RELEASE_TICK = 60;
    static final int RECOVERY_TICK = 80;
    static final int WARD_TICKS = 160;
    private static final int TELL_PERIOD = 240;
    private static final int ASCEND_TICKS = 40;

    enum Lifecycle { ACTIVE, FROZEN, TERMINAL }
    enum Ward { UNWARDED, SHIELDED, OPEN }
    enum State { READY, WINDUP, WARNING, COUNTER_WINDOW, RECOVERY, WARD_OPEN, TRANSITION, FROZEN, TERMINAL }
    enum Event { NONE, TELL, WARNING, REVEAL, RELEASE, RECOVERED, WARD_EXPIRED }

    private final int finalPhase;
    private final boolean warded;
    private State state;
    private int phase;
    private long nextTell;
    private long tellStart;
    private long wardUntil;

    EncounterFlow(long now, boolean frozen, boolean warded, boolean finale) {
        state = frozen ? State.FROZEN : State.READY;
        this.warded = warded;
        finalPhase = finale ? 2 : 0;
        nextTell = now + 30;
    }

    State state() { return state; }

    Lifecycle lifecycle() {
        return switch (state) {
            case FROZEN -> Lifecycle.FROZEN;
            case TERMINAL -> Lifecycle.TERMINAL;
            default -> Lifecycle.ACTIVE;
        };
    }

    Ward ward() {
        return state == State.WARD_OPEN ? Ward.OPEN : warded ? Ward.SHIELDED : Ward.UNWARDED;
    }

    boolean acceptsDamage(long now) {
        return lifecycle() == Lifecycle.ACTIVE && (!warded || wardOpen(now));
    }
    int phase() { return phase; }
    long nextTell() { return nextTell; }
    long tellStart() { return tellStart; }
    long wardUntil() { return wardUntil; }

    boolean telling() {
        return switch (state) {
            case WINDUP, WARNING, COUNTER_WINDOW, RECOVERY -> true;
            default -> false;
        };
    }

    boolean wardOpen(long now) {
        return state == State.WARD_OPEN && now < wardUntil;
    }

    boolean canCounter(long now) {
        return warded && state == State.COUNTER_WINDOW && now >= tellStart + COUNTER_TICK && now < tellStart + RELEASE_TICK;
    }

    Event step(long now) {
        return switch (state) {
            case TRANSITION, READY -> {
                if (now < nextTell) yield Event.NONE;
                tellStart = now;
                nextTell = now + TELL_PERIOD;
                state = State.WINDUP;
                yield Event.TELL;
            }
            case WINDUP -> transition(now, WARNING_TICK, State.WARNING, Event.WARNING);
            case WARNING -> transition(now, COUNTER_TICK, State.COUNTER_WINDOW, Event.REVEAL);
            case COUNTER_WINDOW -> transition(now, RELEASE_TICK, State.RECOVERY, Event.RELEASE);
            case RECOVERY -> transition(now, RECOVERY_TICK, State.READY, Event.RECOVERED);
            case WARD_OPEN -> {
                if (now < wardUntil) yield Event.NONE;
                wardUntil = 0;
                state = State.READY;
                yield Event.WARD_EXPIRED;
            }
            case FROZEN, TERMINAL -> Event.NONE;
        };
    }

    private Event transition(long now, int offset, State destination, Event event) {
        if (now < tellStart + offset) return Event.NONE;
        state = destination;
        return event;
    }

    void counter(long now) {
        if (!canCounter(now)) throw new IllegalStateException("Counter window is closed");
        state = State.WARD_OPEN;
        wardUntil = now + WARD_TICKS;
    }

    float healthFloor(float startingHealth) {
        return phase < finalPhase ? startingHealth * (finalPhase - phase) / 3 : 0;
    }

    void advance(long now) {
        if (!wardOpen(now) || phase == finalPhase) throw new IllegalStateException("Cannot advance this phase");
        phase++;
        state = State.TRANSITION;
        wardUntil = 0;
        nextTell = now + ASCEND_TICKS;
    }

    void terminate() {
        state = State.TERMINAL;
        wardUntil = 0;
    }
}

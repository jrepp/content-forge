package forge.sevenkettles;

import static forge.sevenkettles.EncounterFlow.Event.*;
import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

final class EncounterFlowTest {
    @ParameterizedTest
    @EnumSource(Tier.class)
    void everySchoolTransitionsThroughAnUncounteredCycle(Tier tier) {
        var flow = flow(tier, false);
        assertEquals(EncounterFlow.Lifecycle.ACTIVE, flow.lifecycle());
        assertEquals(NONE, flow.step(29));
        assertEquals(TELL, flow.step(30));
        assertEquals(NONE, flow.step(33));
        assertEquals(WARNING, flow.step(34));
        assertEquals(NONE, flow.step(49));
        assertEquals(REVEAL, flow.step(50));
        assertEquals(tier != Tier.REEDWIFE, flow.canCounter(50));
        assertEquals(NONE, flow.step(89));
        assertFalse(flow.canCounter(90));
        assertEquals(RELEASE, flow.step(90));
        assertEquals(NONE, flow.step(90));
        assertEquals(NONE, flow.step(109));
        assertEquals(RECOVERED, flow.step(110));
        assertEquals(EncounterFlow.State.READY, flow.state());
        assertEquals(tier == Tier.REEDWIFE, flow.acceptsDamage(110));
        assertEquals(TELL, flow.step(270));
    }

    @ParameterizedTest
    @EnumSource(value = Tier.class, names = "REEDWIFE", mode = EnumSource.Mode.EXCLUDE)
    void sixSchoolsCounterBeforeReleaseAndComeBackShielded(Tier tier) {
        var flow = flow(tier, false);
        reveal(flow, 30);
        assertFalse(flow.acceptsDamage(55));
        flow.counter(55);
        assertEquals(EncounterFlow.Ward.OPEN, flow.ward());
        assertTrue(flow.acceptsDamage(214));
        assertEquals(NONE, flow.step(90));
        assertFalse(flow.acceptsDamage(215));
        assertEquals(WARD_EXPIRED, flow.step(215));
        assertEquals(EncounterFlow.Ward.SHIELDED, flow.ward());
        assertEquals(TELL, flow.step(270));
    }

    @Test
    void finaleRequiresNewCountersAcrossBothHealthFloors() {
        var flow = flow(Tier.MIDNIGHT, false);
        assertEquals(320f * 2 / 3, flow.healthFloor(320));
        assertThrows(IllegalStateException.class, () -> flow.advance(30));
        reveal(flow, 30);
        flow.counter(50);
        flow.advance(51);
        assertEquals(1, flow.phase());
        assertEquals(320f / 3, flow.healthFloor(320));
        assertFalse(flow.acceptsDamage(51));
        assertEquals(NONE, flow.step(90));
        reveal(flow, 91);
        flow.counter(111);
        flow.advance(112);
        assertEquals(2, flow.phase());
        assertEquals(0, flow.healthFloor(320));
        assertFalse(flow.acceptsDamage(112));
        reveal(flow, 152);
        flow.counter(172);
        assertTrue(flow.acceptsDamage(172));
        assertThrows(IllegalStateException.class, () -> flow.advance(173));
        flow.terminate();
        assertFalse(flow.acceptsDamage(175));
        assertEquals(NONE, flow.step(1000));
    }

    @ParameterizedTest
    @EnumSource(Tier.class)
    void frozenAndTerminalParentsSuppressChildBehavior(Tier tier) {
        var frozen = flow(tier, true);
        assertEquals(EncounterFlow.Lifecycle.FROZEN, frozen.lifecycle());
        assertEquals(NONE, frozen.step(10000));
        assertFalse(frozen.canCounter(10000));
        assertFalse(frozen.acceptsDamage(10000));
        var active = flow(tier, false);
        assertEquals(TELL, active.step(30));
        active.terminate();
        assertEquals(EncounterFlow.Lifecycle.TERMINAL, active.lifecycle());
        assertEquals(NONE, active.step(34));
        assertEquals(NONE, active.step(50));
        assertEquals(NONE, active.step(90));
        assertFalse(active.acceptsDamage(91));
    }

    private static EncounterFlow flow(Tier tier, boolean frozen) {
        return new EncounterFlow(0, frozen, tier != Tier.REEDWIFE, tier == Tier.MIDNIGHT);
    }

    private static void reveal(EncounterFlow flow, long start) {
        assertEquals(TELL, flow.step(start));
        assertEquals(WARNING, flow.step(start + 4));
        assertEquals(REVEAL, flow.step(start + 20));
    }
}

// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;
import net.neoforged.bus.api.Event;
import net.neoforged.bus.api.EventPriority;
import net.neoforged.bus.api.ICancellableEvent;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.event.IModBusEvent;
import net.neoforged.neoforge.common.NeoForge;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

public class NeoPortTest {
    public static final class Setup extends Event implements IModBusEvent {}
    public static final class Play extends Event implements ICancellableEvent {}

    @Test
    void eachPortOwnsAnIsolatedLifecycleBus() {
        List<String> calls = new ArrayList<>();
        NeoPortInitializer a = bus -> bus.addListener(Setup.class, e -> calls.add("a"));
        NeoPortInitializer b = bus -> bus.addListener(Setup.class, e -> calls.add("b"));
        var first = a.initializeBus();
        var second = b.initializeBus();
        first.post(new Setup());
        assertEquals(List.of("a"), calls);
        second.post(new Setup());
        assertEquals(List.of("a","b"), calls);
        assertThrows(IllegalArgumentException.class, () -> first.post(new Play()));
        assertThrows(IllegalArgumentException.class, () -> NeoForge.EVENT_BUS.post(new Setup()));
    }

    public static final class Listener {
        final List<String> calls = new ArrayList<>();
        @SubscribeEvent(priority = EventPriority.HIGH)
        public void deny(Play event) {
            calls.add("deny");
            event.setCanceled(true);
        }
        @SubscribeEvent public void skipped(Play event) { calls.add("skipped"); }
        public void observe(Play event) { calls.add("observe"); }
    }

    @Test
    void gameplayListenersHonorCancellationAndUnregister() {
        var listener = new Listener();
        NeoForge.EVENT_BUS.register(listener);
        Consumer<Play> observer = listener::observe;
        NeoForge.EVENT_BUS.addListener(EventPriority.LOW, true, Play.class, observer);
        try {
            assertTrue(NeoForge.EVENT_BUS.post(new Play()).isCanceled());
            assertEquals(List.of("deny", "observe"), listener.calls);
        } finally {
            NeoForge.EVENT_BUS.unregister(observer);
            NeoForge.EVENT_BUS.unregister(listener);
        }
        assertFalse(NeoForge.EVENT_BUS.post(new Play()).isCanceled());
        assertEquals(List.of("deny", "observe"), listener.calls);
    }
}

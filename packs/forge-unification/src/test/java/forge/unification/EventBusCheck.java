// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import net.minecraftforge.fml.common.eventhandler.*;
import net.minecraftforge.event.RegistryEvent;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

import java.util.ArrayList;
import java.util.List;

public final class EventBusCheck {
    @Cancelable @Event.HasResult public static class Action extends Event {}
    public static final class Child extends Action {}
    private static final List<String> seen = new ArrayList<>();
    private static final EventBus bus = new EventBus();

    public static final class Port {
        @SubscribeEvent(priority = EventPriority.HIGH)
        public void start(Action action) {
            seen.add("before");
            action.setCanceled(true);
            action.setResult(Event.Result.DENY);
            bus.unregister(this);
        }

        @SubscribeEvent public void skip(Child action) { seen.add("skipped"); }
        @SubscribeEvent(priority = EventPriority.LOW, receiveCanceled = true)
        public void observe(Event action) { seen.add("after"); }
    }

    public static final class Invalid {
        @SubscribeEvent public void a(Event action) { seen.add("invalid"); }
        @SubscribeEvent public void b(String action) {}
    }

    @SubscribeEvent(priority = EventPriority.LOWEST, receiveCanceled = true)
    public static void listener(Action action) { seen.add("static"); }

    private static void rejects(Runnable action) {
        try { action.run(); } catch (IllegalArgumentException expected) { return; }
        throw new AssertionError("Expected an invalid operation to fail");
    }

    public static final class Typed<T> extends RegistryEvent<T> {
        public Typed(Class<T> type) { super(type); }
    }

    public static final class TypedListener {
        int numbers, strings, all;
        @SubscribeEvent public void numbers(Typed<Integer> event) { numbers++; }
        @SubscribeEvent public void strings(Typed<String> event) { strings++; }
        @SubscribeEvent public void all(RegistryEvent<?> event) { all++; }
    }

    @Test
    void keepsTypedRegistrationsSeparate() {
        var local = new EventBus();
        var listener = new TypedListener();
        local.register(listener);
        local.post(new Typed<>(Integer.class));
        assertEquals(1, listener.numbers);
        assertEquals(0, listener.strings);
        local.post(new Typed<>(String.class));
        assertEquals(1, listener.numbers);
        assertEquals(1, listener.strings);
        assertEquals(2, listener.all);
    }

    public static final class Failing {
        @SubscribeEvent public void onAction(Action event) { throw new IllegalStateException("failed port"); }
    }

    @Test
    void propagatesRegistrationAndPortFailures() {
        var local = new EventBus();
        assertThrows(IllegalArgumentException.class, () -> local.register(new Invalid()));
        local.register(new Failing());
        var error = assertThrows(IllegalStateException.class, () -> local.post(new Child()));
        assertEquals("failed port", error.getMessage());
    }

    @Test
    void dispatchesPortedHandlers() {
        rejects(() -> new Event().setCanceled(true));
        rejects(() -> new Event().setResult(Event.Result.DENY));
        rejects(() -> bus.register(new Invalid()));
        var port = new Port();
        bus.register(EventBusCheck.class);
        bus.register(port);
        bus.register(port);
        Child child = new Child();
        if (!bus.post(child) || child.getResult() != Event.Result.DENY) throw new AssertionError();
        if (!seen.equals(List.of("before", "after", "static"))) throw new AssertionError(seen);
        seen.clear();
        if (bus.post(new Child()) || !seen.equals(List.of("static"))) throw new AssertionError(seen);
        bus.unregister(EventBusCheck.class);
        seen.clear();
        bus.post(new Child());
        if (!seen.isEmpty()) throw new AssertionError(seen);
    }
}

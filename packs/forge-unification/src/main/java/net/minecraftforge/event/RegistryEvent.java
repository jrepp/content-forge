// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package net.minecraftforge.event;

import java.util.Objects;
import net.minecraft.registry.Registry;
import net.minecraftforge.fml.common.eventhandler.Event;

public abstract class RegistryEvent<T> extends Event {
    private final Class<T> type;
    protected RegistryEvent(Class<T> type) { this.type = Objects.requireNonNull(type); }
    public final Class<T> getGenericType() { return type; }

    public static final class Register<T> extends RegistryEvent<T> {
        private final Registry<T> registry;
        public Register(Class<T> type, Registry<T> registry) {
            super(type);
            this.registry = Objects.requireNonNull(registry);
        }
        public Registry<T> getRegistry() { return registry; }
    }
}

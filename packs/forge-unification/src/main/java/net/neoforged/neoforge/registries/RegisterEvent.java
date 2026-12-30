// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package net.neoforged.neoforge.registries;

import java.util.function.Consumer;
import java.util.function.Supplier;
import net.minecraft.registry.Registry;
import net.minecraft.registry.RegistryKey;
import net.minecraft.util.Identifier;
import net.neoforged.bus.api.Event;
import net.neoforged.fml.event.IModBusEvent;

public final class RegisterEvent extends Event implements IModBusEvent {
    private final Registry<?> registry;
    public RegisterEvent(Registry<?> registry) { this.registry = registry; }
    public RegistryKey<? extends Registry<?>> getRegistryKey() { return registry.getKey(); }
    public Registry<?> getRegistry() { return registry; }

    @SuppressWarnings("unchecked")
    public <T> Registry<T> getRegistry(RegistryKey<? extends Registry<T>> key) {
        return registry.getKey().equals(key) ? (Registry<T>) registry : null;
    }

    @FunctionalInterface
    public interface RegisterHelper<T> { void register(Identifier id, T entry); }

    public <T> void register(RegistryKey<? extends Registry<T>> key, Identifier id, Supplier<T> factory) {
        Registry<T> target = getRegistry(key);
        if (target != null) Registry.register(target, id, factory.get());
    }

    public <T> void register(RegistryKey<? extends Registry<T>> key, Consumer<RegisterHelper<T>> entries) {
        Registry<T> target = getRegistry(key);
        if (target != null) entries.accept((id, value) -> Registry.register(target, id, value));
    }
}

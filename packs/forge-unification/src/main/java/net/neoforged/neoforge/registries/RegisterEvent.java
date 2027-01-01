// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package net.neoforged.neoforge.registries;

import java.util.function.Consumer;
import java.util.function.Supplier;
import net.minecraft.core.Registry;
import net.minecraft.resources.ResourceKey;
import net.minecraft.resources.ResourceLocation;
import net.neoforged.bus.api.Event;
import net.neoforged.fml.event.IModBusEvent;

public final class RegisterEvent extends Event implements IModBusEvent {
    private final Registry<?> registry;
    public RegisterEvent(Registry<?> registry) { this.registry = registry; }
    public ResourceKey<? extends Registry<?>> getRegistryKey() { return registry.key(); }
    public Registry<?> getRegistry() { return registry; }

    @SuppressWarnings("unchecked")
    public <T> Registry<T> getRegistry(ResourceKey<? extends Registry<T>> key) {
        return registry.key().equals(key) ? (Registry<T>) registry : null;
    }

    @FunctionalInterface
    public interface RegisterHelper<T> { void register(ResourceLocation id, T entry); }

    public <T> void register(ResourceKey<? extends Registry<T>> key, ResourceLocation id, Supplier<T> factory) {
        Registry<T> target = getRegistry(key);
        if (target != null) Registry.register(target, id, factory.get());
    }

    public <T> void register(ResourceKey<? extends Registry<T>> key, Consumer<RegisterHelper<T>> entries) {
        Registry<T> target = getRegistry(key);
        if (target != null) entries.accept((id, value) -> Registry.register(target, id, value));
    }
}

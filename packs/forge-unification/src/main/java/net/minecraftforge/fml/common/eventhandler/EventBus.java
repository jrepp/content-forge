// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package net.minecraftforge.fml.common.eventhandler;

import java.lang.invoke.MethodHandle;
import java.lang.invoke.MethodHandles;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.WildcardType;
import java.util.*;
import net.minecraftforge.event.RegistryEvent;

/** Synchronous source-port API. Registrations change the next dispatch, never the current iteration. */
public final class EventBus {
    private record Handler(Object owner, Class<?> type, Class<?> filter, SubscribeEvent options, MethodHandle invoke) {}
    private volatile List<Handler> handlers = List.of();

    private static Class<?> registryFilter(Method method) {
        if (!RegistryEvent.class.isAssignableFrom(method.getParameterTypes()[0])) return null;
        if (method.getGenericParameterTypes()[0] instanceof ParameterizedType parameter) {
            var argument = parameter.getActualTypeArguments()[0];
            if (argument instanceof Class<?> type) return type;
            if (argument instanceof WildcardType wild && wild.getLowerBounds().length == 0
                    && Arrays.equals(wild.getUpperBounds(), new Object[]{Object.class})) return null;
        }
        throw new IllegalArgumentException("Registry subscriber needs a concrete type or ? wildcard: " + method);
    }

    public synchronized void register(Object owner) {
        Objects.requireNonNull(owner);
        if (handlers.stream().anyMatch(h -> h.owner == owner)) return;
        boolean statics = owner instanceof Class<?>;
        Class<?> type = statics ? (Class<?>) owner : owner.getClass();
        var next = new ArrayList<>(handlers);
        Method[] methods = type.getMethods();
        Arrays.sort(methods, Comparator.comparing(Method::toGenericString));
        for (Method method : methods) {
            var options = method.getAnnotation(SubscribeEvent.class);
            if (options == null || method.isBridge() || method.isSynthetic()
                    || Modifier.isStatic(method.getModifiers()) != statics) continue;
            if (method.getParameterCount() != 1 || !Event.class.isAssignableFrom(method.getParameterTypes()[0])
                    || method.getReturnType() != void.class)
                throw new IllegalArgumentException("Invalid event handler " + method);
            try {
                var call = MethodHandles.publicLookup().unreflect(method);
                next.add(new Handler(owner, method.getParameterTypes()[0], registryFilter(method), options, statics ? call : call.bindTo(owner)));
            } catch (IllegalAccessException e) {
                throw new IllegalArgumentException("Subscriber and method must be public: " + method, e);
            }
        }
        if (next.size() == handlers.size()) throw new IllegalArgumentException("No matching public subscribers on " + type);
        next.sort(Comparator.comparing(h -> h.options.priority()));
        handlers = List.copyOf(next);
    }

    public synchronized void unregister(Object owner) {
        handlers = handlers.stream().filter(h -> h.owner != owner).toList();
    }

    public boolean post(Event event) {
        Objects.requireNonNull(event);
        for (var h : handlers) {
            if (!h.type.isInstance(event) || (event.isCanceled() && !h.options.receiveCanceled())) continue;
            if (h.filter != null && ((RegistryEvent<?>) event).getGenericType() != h.filter) continue;
            try {
                h.invoke.invoke(event);
            } catch (RuntimeException | Error e) {
                throw e;
            } catch (Throwable e) {
                throw new IllegalStateException("Failed event handler for " + h.type.getName(), e);
            }
        }
        return event.isCanceled();
    }
}

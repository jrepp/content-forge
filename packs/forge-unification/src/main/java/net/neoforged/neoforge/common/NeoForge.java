// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package net.neoforged.neoforge.common;

import net.neoforged.bus.api.BusBuilder;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.event.IModBusEvent;

public final class NeoForge {
    private NeoForge() {}
    public static final IEventBus EVENT_BUS = BusBuilder.builder()
        .classChecker(type -> {
            if (IModBusEvent.class.isAssignableFrom(type))
                throw new IllegalArgumentException("Use the port's mod bus for " + type.getName());
        }).checkTypesOnDispatch().build();
}

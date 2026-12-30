// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import net.neoforged.bus.api.BusBuilder;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.event.IModBusEvent;

/** Opt in through the content-forge:neoports Fabric entrypoint. */
public interface NeoPortInitializer {
    void subscribe(IEventBus modBus);

    default IEventBus initializeBus() {
        var bus = BusBuilder.builder().markerType(IModBusEvent.class).checkTypesOnDispatch().build();
        subscribe(bus);
        return bus;
    }
}

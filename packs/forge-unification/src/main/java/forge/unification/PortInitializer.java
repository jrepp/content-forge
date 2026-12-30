// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.unification;

import net.minecraftforge.fml.common.eventhandler.EventBus;

/** Opt in from fabric.mod.json under the "content-forge:ports" entrypoint. */
public interface PortInitializer {
    void subscribe(EventBus bus);
}

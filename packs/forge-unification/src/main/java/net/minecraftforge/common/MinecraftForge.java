// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package net.minecraftforge.common;

import net.minecraftforge.fml.common.eventhandler.EventBus;

public final class MinecraftForge {
    private MinecraftForge() {}
    public static final EventBus EVENT_BUS = new EventBus();
}

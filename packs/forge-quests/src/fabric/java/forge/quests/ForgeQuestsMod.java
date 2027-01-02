// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.quests;

import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.attachment.v1.AttachmentRegistry;
import net.fabricmc.fabric.api.attachment.v1.AttachmentType;
import net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback;
import net.fabricmc.fabric.api.entity.event.v1.ServerEntityCombatEvents;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.fabricmc.fabric.api.event.player.UseBlockCallback;
import net.fabricmc.fabric.api.event.player.UseItemCallback;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerPlayer;

/** Fabric entrypoint: attachment-backed quest progress + Fabric event hooks. */
public final class ForgeQuestsMod implements ModInitializer {
    /** Saved with the player, next to the inventory. A reward and the note that it was taken are always written together. */
    private static final AttachmentType<QuestProgress> PROGRESS = AttachmentRegistry.<QuestProgress>builder()
        .persistent(QuestProgress.CODEC).initializer(QuestProgress::new).copyOnDeath()
        .buildAndRegister(new ResourceLocation("forge_quests", "progress"));

    @Override public void onInitialize() {
        Quests.PLATFORM = new Quests.Platform() {
            @Override public QuestProgress progress(ServerPlayer player) { return player.getAttachedOrCreate(PROGRESS); }
            @Override public void copyProgress(ServerPlayer from, ServerPlayer to) {
                to.setAttached(PROGRESS, QuestProgress.load(from.getAttachedOrCreate(PROGRESS).save()));
            }
        };
        ServerLifecycleEvents.SERVER_STARTED.register(Quests::load);
        ServerLifecycleEvents.END_DATA_PACK_RELOAD.register((server, resources, success) -> { if (success) Quests.load(server); });
        ServerTickEvents.END_SERVER_TICK.register(Quests::tick);
        ServerEntityCombatEvents.AFTER_KILLED_OTHER_ENTITY.register((level, killer, killed) -> Quests.killed(killer, killed));
        UseBlockCallback.EVENT.register(Quests::useBlock);
        UseItemCallback.EVENT.register(Quests::useItem);
        CommandRegistrationCallback.EVENT.register((dispatcher, access, environment) -> Quests.registerCommand(dispatcher));
    }
}

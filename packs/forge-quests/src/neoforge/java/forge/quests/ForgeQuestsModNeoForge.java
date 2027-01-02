// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package forge.quests;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.event.AddReloadListenerEvent;
import net.neoforged.neoforge.event.RegisterCommandsEvent;
import net.neoforged.neoforge.event.entity.living.LivingDeathEvent;
import net.neoforged.neoforge.event.entity.player.PlayerEvent;
import net.neoforged.neoforge.event.entity.player.PlayerInteractEvent;
import net.neoforged.neoforge.event.level.LevelEvent;
import net.neoforged.neoforge.event.server.ServerStartedEvent;
import net.neoforged.neoforge.event.TickEvent;
import net.neoforged.neoforge.registries.NeoForgeRegistries;
import net.neoforged.neoforge.registries.datamaps.DataMapType;
import net.neoforged.neoforge.attachment.AttachmentType;

/** NeoForge entrypoint: attachment-backed quest progress + NeoForge event bus hooks. */
@Mod("forge_quests")
public final class ForgeQuestsModNeoForge {
    private static final AttachmentType<QuestProgress> PROGRESS = AttachmentType.builder(QuestProgress::new)
        .serialize(new net.neoforged.neoforge.attachment.IAttachmentSerializer<CompoundTag, QuestProgress>() {
            @Override public CompoundTag write(QuestProgress value) {
                CompoundTag out = new CompoundTag();
                out.put("p", value.save());
                return out;
            }
            @Override public QuestProgress read(net.neoforged.neoforge.attachment.IAttachmentHolder holder, CompoundTag tag) {
                return QuestProgress.load(tag.get("p"));
            }
        })
        .copyOnDeath()
        .build();

    private static final Map<UUID, QuestProgress> FALLBACK = new ConcurrentHashMap<>();

    public ForgeQuestsModNeoForge(IEventBus modBus) {
        final net.minecraft.server.MinecraftServer[] current = new net.minecraft.server.MinecraftServer[1];
        // DeferredRegister for attachment types keeps registration lifecycle-clean.
        var ATTACHMENTS = net.neoforged.neoforge.registries.DeferredRegister.create(
            NeoForgeRegistries.ATTACHMENT_TYPES, "forge_quests");
        ATTACHMENTS.register("progress", () -> PROGRESS);
        ATTACHMENTS.register(modBus);

        Quests.PLATFORM = new Quests.Platform() {
            @Override public QuestProgress progress(ServerPlayer player) {
                return ((net.neoforged.neoforge.attachment.IAttachmentHolder) player).getData(PROGRESS);
            }
            @Override public void copyProgress(ServerPlayer from, ServerPlayer to) {
                ((net.neoforged.neoforge.attachment.IAttachmentHolder) to).setData(PROGRESS, QuestProgress.load(((net.neoforged.neoforge.attachment.IAttachmentHolder) from).getData(PROGRESS).save()));
            }
        };

        NeoForge.EVENT_BUS.addListener((ServerStartedEvent e) -> { current[0] = e.getServer(); Quests.load(e.getServer()); });
        NeoForge.EVENT_BUS.addListener((AddReloadListenerEvent e) -> {
            var server = current[0];
            if (server != null) e.addListener((barrier, rm, prep, apply, exec, game) ->
                java.util.concurrent.CompletableFuture.completedFuture(null).thenRunAsync(() -> Quests.load(server), game));
        });
        NeoForge.EVENT_BUS.addListener((TickEvent.ServerTickEvent e) -> { if (e.phase == TickEvent.Phase.END) Quests.tick(e.getServer()); });
        NeoForge.EVENT_BUS.addListener((LivingDeathEvent e) -> {
            if (e.getSource().getEntity() instanceof ServerPlayer killer) Quests.killed(killer, e.getEntity());
        });
        NeoForge.EVENT_BUS.addListener((PlayerInteractEvent.RightClickBlock e) -> {
            var result = Quests.useBlock(e.getEntity(), e.getLevel(), e.getHand(),
                e.getHitVec());
            if (result == net.minecraft.world.InteractionResult.SUCCESS) { e.setCanceled(true); e.setCancellationResult(result); }
        });
        NeoForge.EVENT_BUS.addListener((PlayerInteractEvent.RightClickItem e) -> {
            var result = Quests.useItem(e.getEntity(), e.getLevel(), e.getHand());
            if (result.getResult() == net.minecraft.world.InteractionResult.SUCCESS) e.setCanceled(true);
        });
        NeoForge.EVENT_BUS.addListener((RegisterCommandsEvent e) -> Quests.registerCommand(e.getDispatcher()));
        NeoForge.EVENT_BUS.addListener((PlayerEvent.PlayerLoggedInEvent e) -> {
            if (e.getEntity() instanceof ServerPlayer p) {
                QuestProgress saved = FALLBACK.remove(p.getUUID());
                if (saved != null) ((net.neoforged.neoforge.attachment.IAttachmentHolder) p).setData(PROGRESS, saved);
            }
        });
        NeoForge.EVENT_BUS.addListener((PlayerEvent.PlayerLoggedOutEvent e) -> {
            if (e.getEntity() instanceof ServerPlayer p) FALLBACK.put(p.getUUID(), ((net.neoforged.neoforge.attachment.IAttachmentHolder) p).getData(PROGRESS));
        });
    }

}

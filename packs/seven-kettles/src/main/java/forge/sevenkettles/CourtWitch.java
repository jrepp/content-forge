package forge.sevenkettles;

import static forge.sevenkettles.EncounterFlow.COUNTER_TICK;
import static forge.sevenkettles.EncounterFlow.RELEASE_TICK;
import static forge.sevenkettles.EncounterFlow.WARNING_TICK;

import com.google.gson.Gson;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import net.minecraft.core.particles.ParticleTypes;
import net.minecraft.core.particles.SimpleParticleType;
import net.minecraft.network.chat.Component;
import net.minecraft.network.syncher.EntityDataAccessor;
import net.minecraft.network.syncher.EntityDataSerializers;
import net.minecraft.network.syncher.SynchedEntityData;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.sounds.SoundEvent;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.util.Mth;
import net.minecraft.world.Difficulty;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.effect.MobEffects;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.MoverType;
import net.minecraft.world.entity.ai.attributes.AttributeSupplier;
import net.minecraft.world.entity.ai.attributes.Attributes;
import net.minecraft.world.entity.ai.goal.LookAtPlayerGoal;
import net.minecraft.world.entity.monster.Monster;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.level.ClipContext;
import net.minecraft.world.level.Level;
import net.minecraft.world.phys.HitResult;
import net.minecraft.world.phys.Vec3;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import software.bernie.geckolib.animatable.GeoEntity;
import software.bernie.geckolib.core.animatable.instance.AnimatableInstanceCache;
import software.bernie.geckolib.core.animation.AnimatableManager;
import software.bernie.geckolib.core.animation.AnimationController;
import software.bernie.geckolib.core.animation.RawAnimation;
import software.bernie.geckolib.util.GeckoLibUtil;

public final class CourtWitch extends Monster implements GeoEntity {
    private static final Logger LOG = LoggerFactory.getLogger(CourtWitch.class);
    private static final EntityDataAccessor<Integer> ACTION = SynchedEntityData.defineId(CourtWitch.class, EntityDataSerializers.INT);
    private static final EntityDataAccessor<Long> START = SynchedEntityData.defineId(CourtWitch.class, EntityDataSerializers.LONG);
    private static final EntityDataAccessor<Integer> SEQUENCE = SynchedEntityData.defineId(CourtWitch.class, EntityDataSerializers.INT);
    private static final EntityDataAccessor<Integer> PHASE = SynchedEntityData.defineId(CourtWitch.class, EntityDataSerializers.INT);
    private static final EntityDataAccessor<Long> OPEN_UNTIL = SynchedEntityData.defineId(CourtWitch.class, EntityDataSerializers.LONG);
    private static final EntityDataAccessor<Integer> POSE_TICK = SynchedEntityData.defineId(CourtWitch.class, EntityDataSerializers.INT);
    private static final Gson EVENT_JSON = new Gson();
    private final AnimatableInstanceCache cache = GeckoLibUtil.createInstanceCache(this);
    final Tier tier;
    private Set<UUID> party = Set.of();
    private Vec3 origin;
    private Vec3 marker;
    private EncounterFlow flow;
    private long eventSequence;
    private BehaviorState lastState;
    private long nextThrow;
    private long missingSince = -1;
    private Difficulty startingDifficulty;
    private boolean rehearsal;
    private boolean freeze;
    private float startingHp;
    private float healing;
    private long echoUntil;
    private final List<CourtWitch> echoes = new ArrayList<>(2);
    private final List<BrewShot> shots = new ArrayList<>(3);
    private int strafe = 1;
    private final java.util.Map<UUID, Long> retries = new java.util.HashMap<>(4);

    CourtWitch(EntityType<? extends CourtWitch> type, Level world, Tier tier) {
        super(type, world);
        this.tier = tier;
        setPersistenceRequired();
        setNoGravity(true);
        setSilent(true);
    }

    static byte[] trackedFields() {
        return new byte[]{(byte) ACTION.getId(), (byte) START.getId(), (byte) SEQUENCE.getId(),
                (byte) PHASE.getId(), (byte) OPEN_UNTIL.getId(), (byte) POSE_TICK.getId()};
    }

    static AttributeSupplier.Builder attributes(Tier tier) {
        return Monster.createMonsterAttributes()
                .add(Attributes.MAX_HEALTH, tier.hp)
                .add(Attributes.MOVEMENT_SPEED, 0.24)
                .add(Attributes.KNOCKBACK_RESISTANCE, 1);
    }

    void start(Set<UUID> participants, boolean practice, boolean freezePose) {
        party = Set.copyOf(participants);
        origin = position();
        marker = origin.add(0, 0.12, 2);
        rehearsal = practice;
        startingDifficulty = level().getDifficulty();
        freeze = freezePose;
        startingHp = tier.hp * (1 + .5f * (party.size() - 1));
        getAttribute(Attributes.MAX_HEALTH).setBaseValue(startingHp);
        setHealth(startingHp);
        flow = new EncounterFlow(level().getGameTime(), freeze, tier != Tier.REEDWIFE, tier == Tier.MIDNIGHT);
        nextThrow = flow.nextTell() + 85;
        audit("start");
    }

    @Override
    protected void registerGoals() {
        goalSelector.addGoal(0, new LookAtPlayerGoal(this, Player.class, 8));
    }

    @Override
    protected void defineSynchedData() {
        super.defineSynchedData();
        entityData.define(ACTION, Cast.IDLE.ordinal());
        entityData.define(START, 0L);
        entityData.define(SEQUENCE, 0);
        entityData.define(PHASE, 0);
        entityData.define(OPEN_UNTIL, 0L);
        entityData.define(POSE_TICK, -1);
    }

    void pose(String action, int tick) {
        entityData.set(POSE_TICK, tick);
        setAction(action, level().getGameTime(), "pose_selected");
    }

    private String action() {
        return Cast.values()[entityData.get(ACTION)].key();
    }

    private void syncFlow() {
        entityData.set(OPEN_UNTIL, flow.wardUntil());
        entityData.set(PHASE, flow.phase());
    }

    private int phase() {
        return flow == null ? 0 : flow.phase();
    }

    private void setAction(String action, long tick) {
        setAction(action, tick, action);
    }

    private void setAction(String action, long tick, String event) {
        entityData.set(START, tick);
        entityData.set(ACTION, Cast.of(action).ordinal());
        entityData.set(SEQUENCE, entityData.get(SEQUENCE) + 1);
        audit(event);
    }

    @Override
    public void registerControllers(AnimatableManager.ControllerRegistrar controllers) {
        controllers.add(new AnimationController<CourtWitch>(this, "pose", 0, state -> {
            String action = action();
            String base = action.equals("idle") && state.isMoving() ? "walk" : action;
            // Ease between airborne locomotion and the planted casting stance.
            // The running cast still samples the server clock below. Frozen studies
            // and impact reactions must enter their requested pose immediately.
            boolean airborne = tier == Tier.GLASS || tier == Tier.MIDNIGHT;
            boolean blend = airborne && entityData.get(POSE_TICK) < 0 && switch (base) {
                case "idle", "walk", "signature", "still_bell", "stitch_dawn", "ascend", "drink", "throw" -> true;
                default -> false;
            };
            state.getController().setTransitionLength(blend ? 3 : 0);
            String name = "animation." + tier.id + "." + base;
            return state.setAndContinue(base.equals("idle") || base.equals("walk")
                    ? RawAnimation.begin().thenLoop(name) : RawAnimation.begin().thenPlayAndHold(name));
        }) {
            @Override
            protected double adjustTick(double tick) {
                double vanilla = super.adjustTick(tick);
                int pose = entityData.get(POSE_TICK);
                if (pose >= 0 && getAnimationState() == State.RUNNING) return pose;
                String cast = action();
                if (!cast.equals("idle") && !cast.equals("walk") && getAnimationState() == State.RUNNING) {
                    return Math.max(0, level().getGameTime() - entityData.get(START)) + tick % 1;
                }
                return vanilla;
            }
        });
    }

    @Override
    public AnimatableInstanceCache getAnimatableInstanceCache() {
        return cache;
    }

    @Override
    public void tick() {
        super.tick();
        forge.kit.KitPlatform.tick(this);
    }

    void tickEncounter(ServerLevel world) {
        if (echoUntil > 0) {
            if (world.getGameTime() >= echoUntil) discard();
            return;
        }
        if (origin == null || world.getDifficulty() != startingDifficulty) {
            discard();
            return;
        }
        if (getY() < origin.y - .5 || position().subtract(origin).horizontalDistanceSqr() > 80) {
            moveTo(origin.x, origin.y, origin.z, getYRot(), getXRot());
        }
        if (flow.lifecycle() != EncounterFlow.Lifecycle.ACTIVE) return;
        long now = world.getGameTime();
        if (players(world).findAny().isEmpty()) {
            if (missingSince < 0) missingSince = now;
            if (now - missingSince >= 600) {
                audit("abandoned");
                discard();
                return;
            }
        } else {
            missingSince = -1;
        }
        if (now % 20 == 0) players(world).filter(player -> player.distanceToSqr(origin) >= 100)
                .forEach(player -> player.displayClientMessage(Component.literal("Court boundary ahead. Return to stay in the encounter."), true));
        tickShots(world);
        for (var transition = flow.step(now); transition != EncounterFlow.Event.NONE; transition = flow.step(now)) {
            switch (transition) {
                case TELL -> {
                    if (tier == Tier.HOUSE && getY() > origin.y) {
                        move(MoverType.SELF, new Vec3(0, origin.y - getY(), 0));
                    }
                    setAction(signature(), now, "tell_started");
                    if (tier == Tier.GLASS) spawnEchoes(world, now);
                }
                case WARNING, REVEAL -> playCue(world, transition == EncounterFlow.Event.WARNING);
                case RELEASE -> {
                    release(world, "release");
                    clearEchoes();
                }
                case RECOVERED -> setAction("idle", now, "recovered");
                case WARD_EXPIRED -> {
                    syncFlow();
                    audit("ward_expired");
                }
                default -> throw new IllegalStateException("Unrecognized court transition");
            }
        }
        if (flow.wardOpen(now) && now % 20 == 0) {
            message(world, "Ward open for " + (flow.wardUntil() - now + 19) / 20 + " seconds");
        }
        if (flow.telling()) {
            drawCastMarkers(world, now);
        } else {
            String current = action();
            boolean locomotion = current.equals("idle") || current.equals("walk");
            if (locomotion && !flow.wardOpen(now)) moveInCourt(world, now);
            long elapsed = now - entityData.get(START);
            if (current.equals("throw") && elapsed == 16) {
                release(world, "throw_release");
            }
            if (current.equals("drink") && elapsed >= 32) {
                healLimited(4);
                setAction("idle", now);
            } else if (current.equals("throw") && elapsed >= 24
                    || current.equals("hurt") && elapsed >= 6 || current.equals("break_ward") && elapsed >= 12
                    || current.equals("ascend") && elapsed >= 40) {
                setAction("idle", now);
            } else if (tier == Tier.REEDWIFE && locomotion && now >= nextThrow && now + 32 < flow.nextTell()) {
                setAction(getHealth() < startingHp * .65f && healing < startingHp * .1f ? "drink" : "throw", now);
                nextThrow = now + 80;
            }
        }
    }

    private void playCue(ServerLevel world, boolean warning) {
        SoundEvent sound = switch (tier) {
            case REEDWIFE -> SoundEvents.WITCH_AMBIENT;
            case TALLOW -> SoundEvents.FIRECHARGE_USE;
            case BRIAR -> SoundEvents.ROOTED_DIRT_BREAK;
            case GLASS -> SoundEvents.AMETHYST_BLOCK_CHIME;
            case BELL -> SoundEvents.BELL_BLOCK;
            case HOUSE -> SoundEvents.ANVIL_LAND;
            case MIDNIGHT -> SoundEvents.RESPAWN_ANCHOR_CHARGE;
        };
        world.playSound(null, blockPosition(), sound, SoundSource.HOSTILE, 1f, warning ? .8f : 1.2f);
        message(world, tier.cue(phase()) + (!warning && tier != Tier.REEDWIFE ? " · counter now" : ""));
        audit(warning ? "warning" : "reveal");
    }

    private void drawCastMarkers(ServerLevel world, long now) {
        long elapsed = now - flow.tellStart();
        if (elapsed < WARNING_TICK || elapsed >= RELEASE_TICK || elapsed % 4 != 0) return;
        drawTell(world, elapsed);
        if (elapsed >= COUNTER_TICK) {
            world.sendParticles(ParticleTypes.END_ROD, marker.x, marker.y + .25, marker.z,
                    5, .32, .15, .32, .01);
        }
    }

    private String signature() {
        if (tier != Tier.MIDNIGHT) return "signature";
        return switch (phase()) {
            case 1 -> "still_bell";
            case 2 -> "stitch_dawn";
            default -> "signature";
        };
    }

    private java.util.stream.Stream<ServerPlayer> players(ServerLevel world) {
        return world.getPlayers(player -> party.contains(player.getUUID())
                && player.isAlive() && !player.isSpectator() && player.distanceToSqr(origin) <= 144).stream();
    }

    private void message(ServerLevel world, String text) {
        players(world).forEach(player -> player.displayClientMessage(Component.literal(text), true));
    }

    private void release(ServerLevel world, String event) {
        audit(event);
        if (tier == Tier.REEDWIFE || tier == Tier.TALLOW || tier == Tier.GLASS) {
            shoot(world);
            return;
        }
        world.sendParticles(ParticleTypes.WITCH, marker.x, marker.y + .4, marker.z, 30, 1, .3, 1, .04);
        if (tier == Tier.BELL || tier == Tier.MIDNIGHT && phase() == 1) {
            world.playSound(null, blockPosition(), SoundEvents.BELL_BLOCK, SoundSource.HOSTILE, 1f, .65f);
        }
        if (tier == Tier.BRIAR && !rehearsal && world.getBlockState(blockPosition().below()).isRedstoneConductor(world, blockPosition().below())) {
            healLimited(4);
        }
        players(world).forEach(player -> {
            Vec3 offset = player.position().subtract(origin);
            double distance = offset.horizontalDistance();
            boolean hit = switch (tier) {
                case REEDWIFE, TALLOW, GLASS -> false;
                case BRIAR -> player.distanceToSqr(marker) <= 10;
                case BELL -> distance >= 2 && distance <= 8 && offset.x >= -.8;
                case HOUSE -> Math.abs(offset.z - 2) <= 1.4 && Math.abs(offset.x) <= 3;
                case MIDNIGHT -> switch (phase()) {
                    case 1 -> distance >= 2 && distance <= 9 && Math.abs(offset.x) > .9;
                    case 2 -> player.distanceToSqr(marker) <= 25;
                    default -> distance <= 9 && offset.x >= -1;
                };
            };
            if (!hit || rehearsal || player.isCreative()) {
                effect(schoolEffect(), player, !hit ? "miss" : rehearsal ? "preview" : "immune", 0);
                return;
            }
            switch (tier) {
                case REEDWIFE, TALLOW, GLASS -> { }
                case BRIAR -> {
                    boolean root = player.addEffect(new MobEffectInstance(MobEffects.MOVEMENT_SLOWDOWN, 70), this);
                    boolean poison = player.addEffect(new MobEffectInstance(MobEffects.POISON, 90), this);
                    effect("nature_root", player, root || poison ? "applied" : "resisted", 0);
                }
                case BELL -> {
                    float before = player.getHealth();
                    player.hurt(damageSources().magic(), 6);
                    float taken = before - player.getHealth();
                    effect("blood_siphon", player, taken > 0 ? "applied" : "resisted", taken);
                    if (taken > 0) {
                        healLimited(taken);
                        world.sendParticles(ParticleTypes.HEART, getX(), getY() + 1.3, getZ(), 3, .2, .3, .2, .01);
                    }
                }
                case HOUSE -> {
                    boolean hurt = player.hurt(damageSources().magic(), 6);
                    if (hurt) {
                        player.push(0, .45, 0);
                        player.hurtMarked = true;
                    }
                    effect("house_footfall", player, hurt ? "applied" : "resisted", hurt ? 6 : 0);
                }
                case MIDNIGHT -> {
                    boolean hurt = player.hurt(damageSources().magic(), 8);
                    effect(schoolEffect(), player, hurt ? "applied" : "resisted", hurt ? 8 : 0);
                }
            }
        });
    }

    private String schoolEffect() {
        return switch (tier) {
            case REEDWIFE -> "alchemy_brew";
            case TALLOW -> "candle_fire";
            case BRIAR -> "nature_root";
            case GLASS -> "lunar_illusion";
            case BELL -> "blood_siphon";
            case HOUSE -> "house_footfall";
            case MIDNIGHT -> switch (phase()) {
                case 1 -> "cosmic_bell";
                case 2 -> "cosmic_dawn";
                default -> "cosmic_wax";
            };
        };
    }

    private void effect(String kind, ServerPlayer target, String outcome, float amount) {
        audit("effect", new Effect(kind, target.getId(), outcome, amount));
    }

    Vec3 courtOrigin() {
        return origin;
    }

    private void moveInCourt(ServerLevel world, long now) {
        ServerPlayer target = players(world).min(java.util.Comparator.comparingDouble(this::distanceToSqr)).orElse(null);
        if (target == null) return;
        Vec3 difference = target.position().subtract(position()).multiply(1, 0, 1);
        Vec3 toward = difference.normalize();
        Vec3 tangent = new Vec3(toward.z * strafe, 0, -toward.x * strafe);
        if (now % 50 == 0) strafe = -strafe;
        Vec3 step = switch (tier) {
            case REEDWIFE -> difference.horizontalDistanceSqr() < 21
                    ? toward.scale(-.12).add(tangent.scale(.04))
                    : tangent.scale(.08).add(toward.scale(.045));
            case TALLOW -> tangent.scale(.065);
            case BRIAR -> toward.scale(difference.horizontalDistanceSqr() > 16 ? .045 : -.035);
            case GLASS -> tangent.scale(.12);
            case BELL -> difference.horizontalDistanceSqr() > 11 ? toward.scale(.055) : Vec3.ZERO;
            case HOUSE -> {
                double time = now % 40;
                double hop = time <= 15 ? .82 * (4 * time * (15 - time)) / (15 * 15) : 0;
                yield toward.scale(time <= 15 ? .19 : .028).add(0, origin.y + hop - getY(), 0);
            }
            case MIDNIGHT -> tangent.scale(.04);
        };
        if (position().add(step).subtract(origin).horizontalDistanceSqr() > 16) {
            double elevation = step.y;
            step = origin.subtract(position()).multiply(1, 0, 1).normalize().scale(.075).add(0, elevation, 0);
        }
        Vec3 before = position();
        move(MoverType.SELF, step);
        String locomotion = position().subtract(before).horizontalDistanceSqr() > .0001 ? "walk" : "idle";
        if (!action().equals(locomotion)) setAction(locomotion, now);
        if (now % 20 == 0) recordMovement(target, step, position().subtract(before));
        float facing = (float)(Math.atan2(-difference.x, difference.z) * 180 / Math.PI);
        setYRot(facing);
        setYBodyRot(facing);
        setYHeadRot(facing);
    }

    private void shoot(ServerLevel world) {
        ServerPlayer target = players(world).min(java.util.Comparator.comparingDouble(this::distanceToSqr)).orElse(null);
        if (target == null) return;
        Vec3 start = position().add(-.25, 1.15, .25);
        world.playSound(null, blockPosition(), SoundEvents.WITCH_THROW, SoundSource.HOSTILE, .8f, 1f);
        int count = tier == Tier.TALLOW ? 3 : 1;
        audit("projectile_launch", new Effect(schoolEffect(), target.getId(), "launched", count));
        if (tier == Tier.TALLOW) {
            Vec3 aim = target.position().subtract(start).multiply(1, 0, 1).normalize();
            Vec3 across = new Vec3(aim.z, 0, -aim.x);
            for (int lane : new int[]{-2, 0, 2}) {
                Vec3 end = target.position().add(across.scale(lane * 1.4 + 1.4));
                shots.add(new BrewShot(start, end, .57, .25, ParticleTypes.SMALL_FLAME));
            }
        } else {
            shots.add(new BrewShot(start, target.position().add(0, .4, 0), .42, .31,
                    tier == Tier.GLASS ? ParticleTypes.ENCHANT : ParticleTypes.WITCH));
        }
    }

    private void tickShots(ServerLevel world) {
        shots.removeIf(shot -> {
            boolean flying = shot.advance(world, this);
            boolean hit = players(world).anyMatch(player -> player.getBoundingBox().inflate(.20).contains(shot.position()));
            if (flying && !hit) return false;
            shot.impact(world);
            audit(hit ? "projectile_hit" : "projectile_impact");
            players(world).forEach(player -> {
                if (player.distanceToSqr(shot.position()) > 5) effect(schoolEffect(), player, "miss", 0);
                else if (rehearsal || player.isCreative()) effect(schoolEffect(), player, rehearsal ? "preview" : "immune", 0);
                else potionImpact(player, shot.position());
            });
            return true;
        });
    }

    private void potionImpact(ServerPlayer player, Vec3 impact) {
        float before = player.getHealth();
        String kind;
        boolean affected;
        if (tier == Tier.TALLOW) {
            kind = "candle_fire";
            affected = player.hurt(damageSources().inFire(), 4);
            if (affected) player.setSecondsOnFire(2);
        } else if (tier == Tier.GLASS) {
            kind = "lunar_illusion";
            boolean darkness = player.addEffect(new MobEffectInstance(MobEffects.DARKNESS, 65), this);
            affected = player.hurt(damageSources().magic(), 3) || darkness;
        } else if (player.distanceToSqr(position()) > 36) {
            kind = "alchemy_slowness";
            affected = player.addEffect(new MobEffectInstance(MobEffects.MOVEMENT_SLOWDOWN, 100), this);
        } else if (player.getHealth() >= 8) {
            kind = "alchemy_poison";
            affected = player.addEffect(new MobEffectInstance(MobEffects.POISON, 100), this);
        } else if (player.distanceToSqr(impact) < 2.25) {
            kind = "alchemy_weakness";
            affected = player.addEffect(new MobEffectInstance(MobEffects.WEAKNESS, 100), this);
        } else {
            kind = "alchemy_harming";
            affected = player.hurt(damageSources().magic(), 4);
        }
        effect(kind, player, affected ? "applied" : "resisted", Math.max(0, before - player.getHealth()));
    }

    private void healLimited(float amount) {
        float actual = Math.min(amount, Math.min(startingHp - getHealth(), startingHp * .1f - healing));
        if (actual > 0) {
            heal(actual);
            healing += actual;
            audit("heal", new Effect(schoolEffect(), getId(), "applied", actual));
        }
    }

    @Override
    public InteractionResult mobInteract(Player player, InteractionHand hand) {
        if (player.level().isClientSide) return tier.counter.isEmpty() ? InteractionResult.PASS : InteractionResult.SUCCESS;
        if (!(player instanceof ServerPlayer participant) || tier.counter.isEmpty()
                || !party.contains(player.getUUID()) || freeze || player.isSpectator()) return InteractionResult.PASS;
        tryCounter(participant, hand);
        return InteractionResult.CONSUME;
    }

    boolean tryCounter(ServerPlayer player, InteractionHand hand) {
        if (tier.counter.isEmpty() || freeze || player.isSpectator() || !party.contains(player.getUUID())) return false;
        ServerLevel world = player.serverLevel();
        long now = world.getGameTime();
        if (now < retries.getOrDefault(player.getUUID(), 0L)) return false;
        boolean valid = player.getItemInHand(hand).is(SevenKettles.ITEMS.get(tier.counter))
                && flow != null && flow.canCounter(now)
                && player.getEyePosition().distanceToSqr(marker) <= 36
                && world.clip(new ClipContext(player.getEyePosition(), marker,
                ClipContext.Block.COLLIDER, ClipContext.Fluid.NONE, player)).getType() == HitResult.Type.MISS;
        if (!valid) {
            retries.put(player.getUUID(), now + 20);
            player.displayClientMessage(Component.literal("Missed the opening. Use " + tier.counter + " at the lit mark."), true);
            audit("counter_miss");
            return false;
        }
        flow.counter(now);
        syncFlow();
        clearEchoes();
        setAction("break_ward", now, "counter_success");
        world.playSound(null, blockPosition(), SoundEvents.AMETHYST_BLOCK_BREAK, SoundSource.HOSTILE, 1f, 1.6f);
        return true;
    }

    @Override
    public boolean hurt(DamageSource source, float amount) {
        if (!(level() instanceof ServerLevel world) || freeze || !(amount > 0)
                || !(source.getEntity() instanceof ServerPlayer player)
                || !party.contains(player.getUUID()) || player.isSpectator() || origin == null
                || player.distanceToSqr(origin) > 144 || !flow.acceptsDamage(world.getGameTime())) {
            if (!level().isClientSide) audit("damage_blocked");
            return false;
        }
        float floor = flow.healthFloor(startingHp);
        boolean damaged = super.hurt(source, Mth.clamp(amount, 0, Math.max(0, getHealth() - floor)));
        if (!damaged || !isAlive()) return damaged;
        long now = world.getGameTime();
        if (floor > 0 && getHealth() <= floor + .001f) {
            flow.advance(now);
            syncFlow();
            setAction("ascend", now, "phase_advanced");
            message(world, tier.cue(phase()));
        } else if (!flow.telling() && !action().equals("break_ward")) {
            setAction("hurt", now);
        }
        return true;
    }

    @Override
    public void die(DamageSource source) {
        if (level() instanceof ServerLevel world) {
            if (flow != null) {
                flow.terminate();
                syncFlow();
                setAction("death", world.getGameTime());
            }
            clearEchoes();
            shots.clear();
            if (!rehearsal && !freeze) Progress.get(world.getServer()).clear(party, tier, getUUID(), world.getDayTime() / 24000);
        }
        super.die(source);
    }

    private void drawTell(ServerLevel world, long elapsed) {
        switch (tier) {
            case REEDWIFE -> particles(world, ParticleTypes.WITCH, origin.add(-.4, 1.2, .3), 4);
            case TALLOW -> {
                for (int side : new int[]{-1, 1}) {
                    for (int distance = 2; distance <= 7; distance++) {
                        particles(world, ParticleTypes.SMALL_FLAME, origin.add(side * distance * .42, .08, distance), 2);
                    }
                }
            }
            case BRIAR -> {
                for (int step = 1; step <= 5; step++) {
                    particles(world, ParticleTypes.SPORE_BLOSSOM_AIR, origin.add(0, .13, step * .7), 3);
                }
                if (elapsed >= COUNTER_TICK) ring(world, ParticleTypes.COMPOSTER, marker, 3.1, false);
            }
            case GLASS -> {
                particles(world, ParticleTypes.ENCHANT, origin.add(0, 1.4, .3), 9);
                if (elapsed >= COUNTER_TICK) ring(world, ParticleTypes.FALLING_OBSIDIAN_TEAR, origin, 5, false);
            }
            case BELL -> ring(world, ParticleTypes.CRIMSON_SPORE, origin, elapsed >= COUNTER_TICK ? 5.5 : 2.5, true);
            case HOUSE -> {
                Vec3 foot = elapsed >= COUNTER_TICK ? marker : origin.add(-2, .12, -1);
                particles(world, ParticleTypes.CLOUD, foot, 10);
                if (elapsed >= COUNTER_TICK) ring(world, ParticleTypes.ELECTRIC_SPARK, foot, 2, false);
            }
            case MIDNIGHT -> ring(world, phase() == 0 ? ParticleTypes.SOUL_FIRE_FLAME
                    : phase() == 1 ? ParticleTypes.FALLING_OBSIDIAN_TEAR : ParticleTypes.REVERSE_PORTAL,
                    phase() == 1 ? marker : origin, (elapsed % 20) * .2 + 2, phase() == 0);
        }
    }

    private void ring(ServerLevel world, SimpleParticleType type, Vec3 center, double radius, boolean safeWest) {
        for (int index = 0; index < 20; index++) {
            double angle = index * Math.PI / 10;
            double x = Math.cos(angle) * radius;
            if (!safeWest || x >= -.8) {
                particles(world, type, center.add(x, .08, Math.sin(angle) * radius), 1);
            }
        }
    }

    private static void particles(ServerLevel world, SimpleParticleType type, Vec3 position, int count) {
        world.sendParticles(type, position.x, position.y, position.z, count, .09, .05, .09, .005);
    }

    private void spawnEchoes(ServerLevel world, long now) {
        for (int side : new int[]{-1, 1}) {
            CourtWitch echo = SevenKettles.TYPES.get(tier).create(world);
            if (echo == null) continue;
            var location = origin.add(side * 2.8, 0, -.7);
            echo.moveTo(location.x, location.y, location.z, getYRot(), 0);
            echo.echoUntil = now + RELEASE_TICK;
            echo.setNoAi(true);
            echo.setNoGravity(true);
            echo.setGlowingTag(true);
            echo.setAction("signature", now + 12);
            if (world.addFreshEntity(echo)) echoes.add(echo);
        }
    }

    private void clearEchoes() {
        echoes.forEach(CourtWitch::discard);
        echoes.clear();
    }

    @Override
    public void remove(RemovalReason reason) {
        if (flow != null && flow.state() != EncounterFlow.State.TERMINAL && !level().isClientSide) {
            flow.terminate();
            syncFlow();
            audit("removed");
        }
        clearEchoes();
        shots.clear();
        super.remove(reason);
    }

    @Override
    public boolean isAttackable() {
        return echoUntil == 0 && super.isAttackable();
    }

    boolean isCounterMarker(net.minecraft.core.BlockPos position) {
        return marker != null && net.minecraft.core.BlockPos.containing(marker).below().equals(position);
    }

    boolean isEncounterActor() {
        return flow != null && echoUntil == 0;
    }

    private String mode() {
        return freeze ? "pose" : rehearsal ? "practice" : "combat";
    }

    String status() {
        return tier.id + " hp=" + getHealth() + " phase=" + (phase() + 1) + " action=" + action()
                + " sequence=" + entityData.get(SEQUENCE) + " start=" + entityData.get(START)
                + " open_until=" + entityData.get(OPEN_UNTIL) + " state=" + flow.state().name().toLowerCase(java.util.Locale.ROOT)
                + " mode=" + mode() + " marker=" + marker + " target=" + getId()
                + " tick=" + level().getGameTime() + " encounter=" + getStringUUID();
    }

    private void audit(String event) {
        audit(event, null, null);
    }

    private void audit(String event, Effect effect) {
        audit(event, effect, null);
    }

    private void recordMovement(ServerPlayer target, Vec3 requested, Vec3 actual) {
        audit("movement", null, new Movement(target.getId(), Position.of(requested), Position.of(actual)));
    }

    private void audit(String event, Effect effect, Movement movement) {
        if (flow == null || level().isClientSide
                || flow.lifecycle() == EncounterFlow.Lifecycle.TERMINAL && lastState != null
                && lastState.lifecycle() == EncounterFlow.Lifecycle.TERMINAL) return;
        var state = new BehaviorState(flow.lifecycle(), flow.state(), flow.ward(), flow.phase());
        var previous = lastState != null && !lastState.equals(state) ? lastState : null;
        lastState = state;
        LOG.info("SK_EVENT {}", EVENT_JSON.toJson(new EncounterEvent(
                1, getStringUUID(), ++eventSequence, level().getGameTime(), getId(), tier.id, mode(),
                state, previous, event, action(), entityData.get(SEQUENCE), entityData.get(START),
                flow.tellStart(), flow.wardUntil(), getHealth(), Position.of(position()), effect, movement
        )));
    }

    private record BehaviorState(EncounterFlow.Lifecycle lifecycle, EncounterFlow.State combat,
                                 EncounterFlow.Ward ward, int phase) { }

    private record Position(double x, double y, double z) {
        static Position of(Vec3 vector) {
            return new Position(vector.x, vector.y, vector.z);
        }
    }

    private record Movement(int target, Position requested, Position actual) { }

    private record Effect(String kind, int target, String outcome, float amount) { }

    private record EncounterEvent(int schema, String encounter, long eventSequence, long tick, int entity,
                                  String variant, String mode, BehaviorState state, BehaviorState previousState,
                                  String event, String clip, int cast, long castStart, long tellStart,
                                  long wardUntil, float health, Position position, Effect effect, Movement movement) { }
}

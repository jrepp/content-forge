package forge.sevenkettles;

import static forge.sevenkettles.EncounterFlow.COUNTER_TICK;
import static forge.sevenkettles.EncounterFlow.RELEASE_TICK;
import static forge.sevenkettles.EncounterFlow.WARNING_TICK;

import com.google.gson.Gson;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import net.minecraft.entity.EntityType;
import net.minecraft.entity.MovementType;
import net.minecraft.entity.ai.goal.LookAtEntityGoal;
import net.minecraft.entity.attribute.DefaultAttributeContainer;
import net.minecraft.entity.attribute.EntityAttributes;
import net.minecraft.entity.damage.DamageSource;
import net.minecraft.entity.data.DataTracker;
import net.minecraft.entity.data.TrackedData;
import net.minecraft.entity.data.TrackedDataHandlerRegistry;
import net.minecraft.entity.effect.StatusEffectInstance;
import net.minecraft.entity.effect.StatusEffects;
import net.minecraft.entity.mob.HostileEntity;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.particle.ParticleTypes;
import net.minecraft.particle.DefaultParticleType;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.sound.SoundCategory;
import net.minecraft.sound.SoundEvent;
import net.minecraft.sound.SoundEvents;
import net.minecraft.text.Text;
import net.minecraft.util.ActionResult;
import net.minecraft.util.Hand;
import net.minecraft.util.hit.HitResult;
import net.minecraft.util.math.MathHelper;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.Difficulty;
import net.minecraft.world.RaycastContext;
import net.minecraft.world.World;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import software.bernie.geckolib.animatable.GeoEntity;
import software.bernie.geckolib.core.animatable.instance.AnimatableInstanceCache;
import software.bernie.geckolib.core.animation.AnimatableManager;
import software.bernie.geckolib.core.animation.AnimationController;
import software.bernie.geckolib.core.animation.RawAnimation;
import software.bernie.geckolib.util.GeckoLibUtil;

public final class CourtWitch extends HostileEntity implements GeoEntity {
    private static final Logger LOG = LoggerFactory.getLogger(CourtWitch.class);
    private static final TrackedData<Integer> ACTION = DataTracker.registerData(CourtWitch.class, TrackedDataHandlerRegistry.INTEGER);
    private static final TrackedData<Long> START = DataTracker.registerData(CourtWitch.class, TrackedDataHandlerRegistry.LONG);
    private static final TrackedData<Integer> SEQUENCE = DataTracker.registerData(CourtWitch.class, TrackedDataHandlerRegistry.INTEGER);
    private static final TrackedData<Integer> PHASE = DataTracker.registerData(CourtWitch.class, TrackedDataHandlerRegistry.INTEGER);
    private static final TrackedData<Long> OPEN_UNTIL = DataTracker.registerData(CourtWitch.class, TrackedDataHandlerRegistry.LONG);
    private static final TrackedData<Integer> POSE_TICK = DataTracker.registerData(CourtWitch.class, TrackedDataHandlerRegistry.INTEGER);
    private static final Gson EVENT_JSON = new Gson();
    private final AnimatableInstanceCache cache = GeckoLibUtil.createInstanceCache(this);
    final Tier tier;
    private Set<UUID> party = Set.of();
    private Vec3d origin;
    private Vec3d marker;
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

    CourtWitch(EntityType<? extends CourtWitch> type, World world, Tier tier) {
        super(type, world);
        this.tier = tier;
        setPersistent();
        setNoGravity(true);
        setSilent(true);
    }

    static byte[] trackedFields() {
        return new byte[]{(byte) ACTION.getId(), (byte) START.getId(), (byte) SEQUENCE.getId(),
                (byte) PHASE.getId(), (byte) OPEN_UNTIL.getId(), (byte) POSE_TICK.getId()};
    }

    static DefaultAttributeContainer.Builder attributes(Tier tier) {
        return HostileEntity.createHostileAttributes()
                .add(EntityAttributes.GENERIC_MAX_HEALTH, tier.hp)
                .add(EntityAttributes.GENERIC_MOVEMENT_SPEED, 0.24)
                .add(EntityAttributes.GENERIC_KNOCKBACK_RESISTANCE, 1);
    }

    void start(Set<UUID> participants, boolean practice, boolean freezePose) {
        party = Set.copyOf(participants);
        origin = getPos();
        marker = origin.add(0, 0.12, 2);
        rehearsal = practice;
        startingDifficulty = getWorld().getDifficulty();
        freeze = freezePose;
        startingHp = tier.hp * (1 + .5f * (party.size() - 1));
        getAttributeInstance(EntityAttributes.GENERIC_MAX_HEALTH).setBaseValue(startingHp);
        setHealth(startingHp);
        flow = new EncounterFlow(getWorld().getTime(), freeze, tier != Tier.REEDWIFE, tier == Tier.MIDNIGHT);
        nextThrow = flow.nextTell() + 85;
        audit("start");
    }

    @Override
    protected void initGoals() {
        goalSelector.add(0, new LookAtEntityGoal(this, PlayerEntity.class, 8));
    }

    @Override
    protected void initDataTracker() {
        super.initDataTracker();
        dataTracker.startTracking(ACTION, Cast.IDLE.ordinal());
        dataTracker.startTracking(START, 0L);
        dataTracker.startTracking(SEQUENCE, 0);
        dataTracker.startTracking(PHASE, 0);
        dataTracker.startTracking(OPEN_UNTIL, 0L);
        dataTracker.startTracking(POSE_TICK, -1);
    }

    void pose(String action, int tick) {
        dataTracker.set(POSE_TICK, tick);
        setAction(action, getWorld().getTime(), "pose_selected");
    }

    private String action() {
        return Cast.values()[dataTracker.get(ACTION)].key();
    }

    private void syncFlow() {
        dataTracker.set(OPEN_UNTIL, flow.wardUntil());
        dataTracker.set(PHASE, flow.phase());
    }

    private int phase() {
        return flow == null ? 0 : flow.phase();
    }

    private void setAction(String action, long tick) {
        setAction(action, tick, action);
    }

    private void setAction(String action, long tick, String event) {
        dataTracker.set(START, tick);
        dataTracker.set(ACTION, Cast.of(action).ordinal());
        dataTracker.set(SEQUENCE, dataTracker.get(SEQUENCE) + 1);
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
            boolean blend = airborne && dataTracker.get(POSE_TICK) < 0 && switch (base) {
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
                int pose = dataTracker.get(POSE_TICK);
                if (pose >= 0 && getAnimationState() == State.RUNNING) return pose;
                String cast = action();
                if (!cast.equals("idle") && !cast.equals("walk") && getAnimationState() == State.RUNNING) {
                    return Math.max(0, getWorld().getTime() - dataTracker.get(START)) + tick % 1;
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

    void tickEncounter(ServerWorld world) {
        if (echoUntil > 0) {
            if (world.getTime() >= echoUntil) discard();
            return;
        }
        if (origin == null || world.getDifficulty() != startingDifficulty) {
            discard();
            return;
        }
        if (getY() < origin.y - .5 || getPos().subtract(origin).horizontalLengthSquared() > 80) {
            refreshPositionAndAngles(origin.x, origin.y, origin.z, getYaw(), getPitch());
        }
        if (flow.lifecycle() != EncounterFlow.Lifecycle.ACTIVE) return;
        long now = world.getTime();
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
        if (now % 20 == 0) players(world).filter(player -> player.squaredDistanceTo(origin) >= 100)
                .forEach(player -> player.sendMessage(Text.literal("Court boundary ahead. Return to stay in the encounter."), true));
        tickShots(world);
        for (var transition = flow.step(now); transition != EncounterFlow.Event.NONE; transition = flow.step(now)) {
            switch (transition) {
                case TELL -> {
                    if (tier == Tier.HOUSE && getY() > origin.y) {
                        move(MovementType.SELF, new Vec3d(0, origin.y - getY(), 0));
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
            long elapsed = now - dataTracker.get(START);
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

    private void playCue(ServerWorld world, boolean warning) {
        SoundEvent sound = switch (tier) {
            case REEDWIFE -> SoundEvents.ENTITY_WITCH_AMBIENT;
            case TALLOW -> SoundEvents.ITEM_FIRECHARGE_USE;
            case BRIAR -> SoundEvents.BLOCK_ROOTED_DIRT_BREAK;
            case GLASS -> SoundEvents.BLOCK_AMETHYST_BLOCK_CHIME;
            case BELL -> SoundEvents.BLOCK_BELL_USE;
            case HOUSE -> SoundEvents.BLOCK_ANVIL_LAND;
            case MIDNIGHT -> SoundEvents.BLOCK_RESPAWN_ANCHOR_CHARGE;
        };
        world.playSound(null, getBlockPos(), sound, SoundCategory.HOSTILE, 1f, warning ? .8f : 1.2f);
        message(world, tier.cue(phase()) + (!warning && tier != Tier.REEDWIFE ? " · counter now" : ""));
        audit(warning ? "warning" : "reveal");
    }

    private void drawCastMarkers(ServerWorld world, long now) {
        long elapsed = now - flow.tellStart();
        if (elapsed < WARNING_TICK || elapsed >= RELEASE_TICK || elapsed % 4 != 0) return;
        drawTell(world, elapsed);
        if (elapsed >= COUNTER_TICK) {
            world.spawnParticles(ParticleTypes.END_ROD, marker.x, marker.y + .25, marker.z,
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

    private java.util.stream.Stream<ServerPlayerEntity> players(ServerWorld world) {
        return world.getPlayers(player -> party.contains(player.getUuid())
                && player.isAlive() && !player.isSpectator() && player.squaredDistanceTo(origin) <= 144).stream();
    }

    private void message(ServerWorld world, String text) {
        players(world).forEach(player -> player.sendMessage(Text.literal(text), true));
    }

    private void release(ServerWorld world, String event) {
        audit(event);
        if (tier == Tier.REEDWIFE || tier == Tier.TALLOW || tier == Tier.GLASS) {
            shoot(world);
            return;
        }
        world.spawnParticles(ParticleTypes.WITCH, marker.x, marker.y + .4, marker.z, 30, 1, .3, 1, .04);
        if (tier == Tier.BELL || tier == Tier.MIDNIGHT && phase() == 1) {
            world.playSound(null, getBlockPos(), SoundEvents.BLOCK_BELL_USE, SoundCategory.HOSTILE, 1f, .65f);
        }
        if (tier == Tier.BRIAR && !rehearsal && world.getBlockState(getBlockPos().down()).isSolidBlock(world, getBlockPos().down())) {
            healLimited(4);
        }
        players(world).forEach(player -> {
            Vec3d offset = player.getPos().subtract(origin);
            double distance = offset.horizontalLength();
            boolean hit = switch (tier) {
                case REEDWIFE, TALLOW, GLASS -> false;
                case BRIAR -> player.squaredDistanceTo(marker) <= 10;
                case BELL -> distance >= 2 && distance <= 8 && offset.x >= -.8;
                case HOUSE -> Math.abs(offset.z - 2) <= 1.4 && Math.abs(offset.x) <= 3;
                case MIDNIGHT -> switch (phase()) {
                    case 1 -> distance >= 2 && distance <= 9 && Math.abs(offset.x) > .9;
                    case 2 -> player.squaredDistanceTo(marker) <= 25;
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
                    boolean root = player.addStatusEffect(new StatusEffectInstance(StatusEffects.SLOWNESS, 70), this);
                    boolean poison = player.addStatusEffect(new StatusEffectInstance(StatusEffects.POISON, 90), this);
                    effect("nature_root", player, root || poison ? "applied" : "resisted", 0);
                }
                case BELL -> {
                    float before = player.getHealth();
                    player.damage(getDamageSources().magic(), 6);
                    float taken = before - player.getHealth();
                    effect("blood_siphon", player, taken > 0 ? "applied" : "resisted", taken);
                    if (taken > 0) {
                        healLimited(taken);
                        world.spawnParticles(ParticleTypes.HEART, getX(), getY() + 1.3, getZ(), 3, .2, .3, .2, .01);
                    }
                }
                case HOUSE -> {
                    boolean hurt = player.damage(getDamageSources().magic(), 6);
                    if (hurt) {
                        player.addVelocity(0, .45, 0);
                        player.velocityModified = true;
                    }
                    effect("house_footfall", player, hurt ? "applied" : "resisted", hurt ? 6 : 0);
                }
                case MIDNIGHT -> {
                    boolean hurt = player.damage(getDamageSources().magic(), 8);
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

    private void effect(String kind, ServerPlayerEntity target, String outcome, float amount) {
        audit("effect", new Effect(kind, target.getId(), outcome, amount));
    }

    Vec3d courtOrigin() {
        return origin;
    }

    private void moveInCourt(ServerWorld world, long now) {
        ServerPlayerEntity target = players(world).min(java.util.Comparator.comparingDouble(this::squaredDistanceTo)).orElse(null);
        if (target == null) return;
        Vec3d difference = target.getPos().subtract(getPos()).multiply(1, 0, 1);
        Vec3d toward = difference.normalize();
        Vec3d tangent = new Vec3d(toward.z * strafe, 0, -toward.x * strafe);
        if (now % 50 == 0) strafe = -strafe;
        Vec3d step = switch (tier) {
            case REEDWIFE -> difference.horizontalLengthSquared() < 21
                    ? toward.multiply(-.12).add(tangent.multiply(.04))
                    : tangent.multiply(.08).add(toward.multiply(.045));
            case TALLOW -> tangent.multiply(.065);
            case BRIAR -> toward.multiply(difference.horizontalLengthSquared() > 16 ? .045 : -.035);
            case GLASS -> tangent.multiply(.12);
            case BELL -> difference.horizontalLengthSquared() > 11 ? toward.multiply(.055) : Vec3d.ZERO;
            case HOUSE -> {
                double time = now % 40;
                double hop = time <= 15 ? .82 * (4 * time * (15 - time)) / (15 * 15) : 0;
                yield toward.multiply(time <= 15 ? .19 : .028).add(0, origin.y + hop - getY(), 0);
            }
            case MIDNIGHT -> tangent.multiply(.04);
        };
        if (getPos().add(step).subtract(origin).horizontalLengthSquared() > 16) {
            double elevation = step.y;
            step = origin.subtract(getPos()).multiply(1, 0, 1).normalize().multiply(.075).add(0, elevation, 0);
        }
        Vec3d before = getPos();
        move(MovementType.SELF, step);
        String locomotion = getPos().subtract(before).horizontalLengthSquared() > .0001 ? "walk" : "idle";
        if (!action().equals(locomotion)) setAction(locomotion, now);
        if (now % 20 == 0) recordMovement(target, step, getPos().subtract(before));
        float facing = (float)(Math.atan2(-difference.x, difference.z) * 180 / Math.PI);
        setYaw(facing);
        setBodyYaw(facing);
        setHeadYaw(facing);
    }

    private void shoot(ServerWorld world) {
        ServerPlayerEntity target = players(world).min(java.util.Comparator.comparingDouble(this::squaredDistanceTo)).orElse(null);
        if (target == null) return;
        Vec3d start = getPos().add(-.25, 1.15, .25);
        world.playSound(null, getBlockPos(), SoundEvents.ENTITY_WITCH_THROW, SoundCategory.HOSTILE, .8f, 1f);
        int count = tier == Tier.TALLOW ? 3 : 1;
        audit("projectile_launch", new Effect(schoolEffect(), target.getId(), "launched", count));
        if (tier == Tier.TALLOW) {
            Vec3d aim = target.getPos().subtract(start).multiply(1, 0, 1).normalize();
            Vec3d across = new Vec3d(aim.z, 0, -aim.x);
            for (int lane : new int[]{-2, 0, 2}) {
                Vec3d end = target.getPos().add(across.multiply(lane * 1.4 + 1.4));
                shots.add(new BrewShot(start, end, .57, .25, ParticleTypes.SMALL_FLAME));
            }
        } else {
            shots.add(new BrewShot(start, target.getPos().add(0, .4, 0), .42, .31,
                    tier == Tier.GLASS ? ParticleTypes.ENCHANT : ParticleTypes.WITCH));
        }
    }

    private void tickShots(ServerWorld world) {
        shots.removeIf(shot -> {
            boolean flying = shot.advance(world, this);
            boolean hit = players(world).anyMatch(player -> player.getBoundingBox().expand(.20).contains(shot.position()));
            if (flying && !hit) return false;
            shot.impact(world);
            audit(hit ? "projectile_hit" : "projectile_impact");
            players(world).forEach(player -> {
                if (player.squaredDistanceTo(shot.position()) > 5) effect(schoolEffect(), player, "miss", 0);
                else if (rehearsal || player.isCreative()) effect(schoolEffect(), player, rehearsal ? "preview" : "immune", 0);
                else potionImpact(player, shot.position());
            });
            return true;
        });
    }

    private void potionImpact(ServerPlayerEntity player, Vec3d impact) {
        float before = player.getHealth();
        String kind;
        boolean affected;
        if (tier == Tier.TALLOW) {
            kind = "candle_fire";
            affected = player.damage(getDamageSources().inFire(), 4);
            if (affected) player.setOnFireFor(2);
        } else if (tier == Tier.GLASS) {
            kind = "lunar_illusion";
            boolean darkness = player.addStatusEffect(new StatusEffectInstance(StatusEffects.DARKNESS, 65), this);
            affected = player.damage(getDamageSources().magic(), 3) || darkness;
        } else if (player.squaredDistanceTo(getPos()) > 36) {
            kind = "alchemy_slowness";
            affected = player.addStatusEffect(new StatusEffectInstance(StatusEffects.SLOWNESS, 100), this);
        } else if (player.getHealth() >= 8) {
            kind = "alchemy_poison";
            affected = player.addStatusEffect(new StatusEffectInstance(StatusEffects.POISON, 100), this);
        } else if (player.squaredDistanceTo(impact) < 2.25) {
            kind = "alchemy_weakness";
            affected = player.addStatusEffect(new StatusEffectInstance(StatusEffects.WEAKNESS, 100), this);
        } else {
            kind = "alchemy_harming";
            affected = player.damage(getDamageSources().magic(), 4);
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
    public ActionResult interactMob(PlayerEntity player, Hand hand) {
        if (player.getWorld().isClient) return tier.counter.isEmpty() ? ActionResult.PASS : ActionResult.SUCCESS;
        if (!(player instanceof ServerPlayerEntity participant) || tier.counter.isEmpty()
                || !party.contains(player.getUuid()) || freeze || player.isSpectator()) return ActionResult.PASS;
        tryCounter(participant, hand);
        return ActionResult.CONSUME;
    }

    boolean tryCounter(ServerPlayerEntity player, Hand hand) {
        if (tier.counter.isEmpty() || freeze || player.isSpectator() || !party.contains(player.getUuid())) return false;
        ServerWorld world = player.getServerWorld();
        long now = world.getTime();
        if (now < retries.getOrDefault(player.getUuid(), 0L)) return false;
        boolean valid = player.getStackInHand(hand).isOf(SevenKettles.ITEMS.get(tier.counter))
                && flow != null && flow.canCounter(now)
                && player.getEyePos().squaredDistanceTo(marker) <= 36
                && world.raycast(new RaycastContext(player.getEyePos(), marker,
                RaycastContext.ShapeType.COLLIDER, RaycastContext.FluidHandling.NONE, player)).getType() == HitResult.Type.MISS;
        if (!valid) {
            retries.put(player.getUuid(), now + 20);
            player.sendMessage(Text.literal("Missed the opening. Use " + tier.counter + " at the lit mark."), true);
            audit("counter_miss");
            return false;
        }
        flow.counter(now);
        syncFlow();
        clearEchoes();
        setAction("break_ward", now, "counter_success");
        world.playSound(null, getBlockPos(), SoundEvents.BLOCK_AMETHYST_BLOCK_BREAK, SoundCategory.HOSTILE, 1f, 1.6f);
        return true;
    }

    @Override
    public boolean damage(DamageSource source, float amount) {
        if (!(getWorld() instanceof ServerWorld world) || freeze || !(amount > 0)
                || !(source.getAttacker() instanceof ServerPlayerEntity player)
                || !party.contains(player.getUuid()) || player.isSpectator() || origin == null
                || player.squaredDistanceTo(origin) > 144 || !flow.acceptsDamage(world.getTime())) {
            if (!getWorld().isClient) audit("damage_blocked");
            return false;
        }
        float floor = flow.healthFloor(startingHp);
        boolean damaged = super.damage(source, MathHelper.clamp(amount, 0, Math.max(0, getHealth() - floor)));
        if (!damaged || !isAlive()) return damaged;
        long now = world.getTime();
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
    public void onDeath(DamageSource source) {
        if (getWorld() instanceof ServerWorld world) {
            if (flow != null) {
                flow.terminate();
                syncFlow();
                setAction("death", world.getTime());
            }
            clearEchoes();
            shots.clear();
            if (!rehearsal && !freeze) Progress.get(world.getServer()).clear(party, tier, getUuid(), world.getTimeOfDay() / 24000);
        }
        super.onDeath(source);
    }

    private void drawTell(ServerWorld world, long elapsed) {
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
                Vec3d foot = elapsed >= COUNTER_TICK ? marker : origin.add(-2, .12, -1);
                particles(world, ParticleTypes.CLOUD, foot, 10);
                if (elapsed >= COUNTER_TICK) ring(world, ParticleTypes.ELECTRIC_SPARK, foot, 2, false);
            }
            case MIDNIGHT -> ring(world, phase() == 0 ? ParticleTypes.SOUL_FIRE_FLAME
                    : phase() == 1 ? ParticleTypes.FALLING_OBSIDIAN_TEAR : ParticleTypes.REVERSE_PORTAL,
                    phase() == 1 ? marker : origin, (elapsed % 20) * .2 + 2, phase() == 0);
        }
    }

    private void ring(ServerWorld world, DefaultParticleType type, Vec3d center, double radius, boolean safeWest) {
        for (int index = 0; index < 20; index++) {
            double angle = index * Math.PI / 10;
            double x = Math.cos(angle) * radius;
            if (!safeWest || x >= -.8) {
                particles(world, type, center.add(x, .08, Math.sin(angle) * radius), 1);
            }
        }
    }

    private static void particles(ServerWorld world, DefaultParticleType type, Vec3d position, int count) {
        world.spawnParticles(type, position.x, position.y, position.z, count, .09, .05, .09, .005);
    }

    private void spawnEchoes(ServerWorld world, long now) {
        for (int side : new int[]{-1, 1}) {
            CourtWitch echo = SevenKettles.TYPES.get(tier).create(world);
            if (echo == null) continue;
            var location = origin.add(side * 2.8, 0, -.7);
            echo.refreshPositionAndAngles(location.x, location.y, location.z, getYaw(), 0);
            echo.echoUntil = now + RELEASE_TICK;
            echo.setAiDisabled(true);
            echo.setNoGravity(true);
            echo.setGlowing(true);
            echo.setAction("signature", now + 12);
            if (world.spawnEntity(echo)) echoes.add(echo);
        }
    }

    private void clearEchoes() {
        echoes.forEach(CourtWitch::discard);
        echoes.clear();
    }

    @Override
    public void remove(RemovalReason reason) {
        if (flow != null && flow.state() != EncounterFlow.State.TERMINAL && !getWorld().isClient) {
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

    boolean isCounterMarker(net.minecraft.util.math.BlockPos position) {
        return marker != null && net.minecraft.util.math.BlockPos.ofFloored(marker).down().equals(position);
    }

    boolean isEncounterActor() {
        return flow != null && echoUntil == 0;
    }

    private String mode() {
        return freeze ? "pose" : rehearsal ? "practice" : "combat";
    }

    String status() {
        return tier.id + " hp=" + getHealth() + " phase=" + (phase() + 1) + " action=" + action()
                + " sequence=" + dataTracker.get(SEQUENCE) + " start=" + dataTracker.get(START)
                + " open_until=" + dataTracker.get(OPEN_UNTIL) + " state=" + flow.state().name().toLowerCase(java.util.Locale.ROOT)
                + " mode=" + mode() + " marker=" + marker + " target=" + getId()
                + " tick=" + getWorld().getTime() + " encounter=" + getUuidAsString();
    }

    private void audit(String event) {
        audit(event, null, null);
    }

    private void audit(String event, Effect effect) {
        audit(event, effect, null);
    }

    private void recordMovement(ServerPlayerEntity target, Vec3d requested, Vec3d actual) {
        audit("movement", null, new Movement(target.getId(), Position.of(requested), Position.of(actual)));
    }

    private void audit(String event, Effect effect, Movement movement) {
        if (flow == null || getWorld().isClient
                || flow.lifecycle() == EncounterFlow.Lifecycle.TERMINAL && lastState != null
                && lastState.lifecycle() == EncounterFlow.Lifecycle.TERMINAL) return;
        var state = new BehaviorState(flow.lifecycle(), flow.state(), flow.ward(), flow.phase());
        var previous = lastState != null && !lastState.equals(state) ? lastState : null;
        lastState = state;
        LOG.info("SK_EVENT {}", EVENT_JSON.toJson(new EncounterEvent(
                1, getUuidAsString(), ++eventSequence, getWorld().getTime(), getId(), tier.id, mode(),
                state, previous, event, action(), dataTracker.get(SEQUENCE), dataTracker.get(START),
                flow.tellStart(), flow.wardUntil(), getHealth(), Position.of(getPos()), effect, movement
        )));
    }

    private record BehaviorState(EncounterFlow.Lifecycle lifecycle, EncounterFlow.State combat,
                                 EncounterFlow.Ward ward, int phase) { }

    private record Position(double x, double y, double z) {
        static Position of(Vec3d vector) {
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

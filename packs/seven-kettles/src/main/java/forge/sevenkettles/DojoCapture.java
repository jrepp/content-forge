package forge.sevenkettles;

import com.google.gson.GsonBuilder;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.LinkedHashMap;
import java.util.Map;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.util.ScreenshotRecorder;
import net.minecraft.client.gui.screen.TitleScreen;
import net.minecraft.client.gui.screen.multiplayer.ConnectScreen;
import net.minecraft.client.network.ServerAddress;
import net.minecraft.client.network.ServerInfo;
import net.minecraft.util.Hand;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Vec3d;
import org.slf4j.LoggerFactory;

final class DojoCapture {
    private static final String IRIS = "net.irisshaders.iris.api.v0.IrisApi";
    private static final String IRIS_CONFIG = "net.irisshaders.iris.api.v0.IrisApiConfig";
    private static final boolean CAPTURE_ENABLED = Boolean.getBoolean("seven_kettles.capture");
    private record GlowDraw(long tick, long submissions) { }
    private static final Map<String, GlowDraw> GLOW_DRAWS = new LinkedHashMap<>();
    private final Path directory;
    private final String address = System.getProperty("seven_kettles.address", "");
    private boolean joined;

    private DojoCapture(Path directory) {
        this.directory = directory;
    }

    static void register() {
        if (!CAPTURE_ENABLED) return;
        Path root = MinecraftClient.getInstance().runDirectory.toPath().resolve("dojocapture");
        var capture = new DojoCapture(root);
        ClientTickEvents.END_CLIENT_TICK.register(capture::poll);
    }

    static void recordGlow(String tier, long tick) {
        if (!CAPTURE_ENABLED) return;
        var previous = GLOW_DRAWS.get(tier);
        GLOW_DRAWS.put(tier, new GlowDraw(tick, previous == null ? 1 : previous.submissions() + 1));
    }

    private void poll(MinecraftClient client) {
        if (!joined && address.matches("127\\.0\\.0\\.1:[0-9]{1,5}") && client.currentScreen instanceof TitleScreen) {
            joined = true;
            ConnectScreen.connect(client.currentScreen, client, ServerAddress.parse(address),
                    new ServerInfo("Seven Kettles Dojo", address, ServerInfo.ServerType.OTHER), false);
            return;
        }
        Path request = directory.resolve("request.txt");
        if (client.player == null || client.world == null || client.currentScreen != null || !Files.isRegularFile(request)) return;
        try {
            String[] command = Files.readString(request).strip().split(" +");
            Files.delete(request);
            if (command.length < 2 || !command[1].matches("[a-zA-Z0-9_-]{1,80}")) throw new IOException("Invalid request");
            switch (command[0]) {
                case "shader" -> {
                    boolean enabled = switch (command[1]) {
                        case "native" -> false;
                        case "bliss" -> true;
                        default -> throw new IOException("Unknown shader mode");
                    };
                    Class<?> api = Class.forName(IRIS);
                    Object instance = api.getMethod("getInstance").invoke(null);
                    Object config = api.getMethod("getConfig").invoke(instance);
                    Class.forName(IRIS_CONFIG).getMethod("setShadersEnabledAndApply", boolean.class).invoke(config, enabled);
                    Files.writeString(directory.resolve("shader.status"), command[1] + "\n");
                }
                case "capture" -> capture(client, command[1]);
                case "counter" -> {
                    int tier = Integer.parseInt(command[1]);
                    if (tier < 2 || tier > 7) throw new IOException("Invalid marker tier");
                    var pos = new BlockPos(tier * Dojo.SPACING, Dojo.Y - 1, 2);
                    client.interactionManager.interactBlock(client.player, Hand.MAIN_HAND,
                            new BlockHitResult(new Vec3d(pos.getX() + .5, pos.getY() + 1, pos.getZ() + .5),
                                    Direction.UP, pos, false));
                    Files.writeString(directory.resolve("counter.status"), tier + "\n");
                }
                default -> throw new IOException("Unknown request");
            }
        } catch (Exception error) {
            LoggerFactory.getLogger(DojoCapture.class).error("Dojo capture request failed", error);
            try {
                Files.writeString(directory.resolve("error.txt"), error.toString() + "\n");
            } catch (IOException ignored) {
                // The client log remains authoritative when the output directory is unavailable.
            }
        }
    }

    private void capture(MinecraftClient client, String id) throws ReflectiveOperationException, IOException {
        Path png = directory.resolve("screenshots").resolve(id + ".png");
        Path details = directory.resolve(id + ".json");
        if (Files.exists(png) || Files.exists(details)) throw new IOException("Capture ID already exists");
        var state = new LinkedHashMap<String, Object>();
        var p = client.player;
        state.put("camera", new double[]{p.getX(), p.getY(), p.getZ(), p.getYaw(), p.getPitch()});
        state.put("timeOfDay", client.world.getTimeOfDay());
        state.put("worldTick", client.world.getTime());
        state.put("fov", client.options.getFov().getValue());
        state.put("frustum", new int[]{client.getFramebuffer().textureWidth, client.getFramebuffer().textureHeight});
        boolean irisInstalled = net.fabricmc.loader.api.FabricLoader.getInstance().isModLoaded("iris");
        state.put("irisInstalled", irisInstalled);
        if (irisInstalled) {
            Class<?> api = Class.forName(IRIS);
            Object iris = api.getMethod("getInstance").invoke(null);
            state.put("irisActive", api.getMethod("isShaderPackInUse").invoke(iris));
        } else {
            state.put("irisActive", false);
        }
        var glowDraws = new LinkedHashMap<String, GlowDraw>();
        GLOW_DRAWS.forEach((tier, draw) -> {
            if (draw.tick() <= client.world.getTime() && client.world.getTime() - draw.tick() <= 20) glowDraws.put(tier, draw);
        });
        state.put("geckoGlowSubmissions", glowDraws);
        state.put("renderer", org.lwjgl.opengl.GL11.glGetString(org.lwjgl.opengl.GL11.GL_RENDERER));
        ScreenshotRecorder.saveScreenshot(directory.toFile(), id + ".png", client.getFramebuffer(), result -> {
            try {
                state.put("result", result.getString());
                Files.writeString(details, new GsonBuilder().setPrettyPrinting().create().toJson(state) + "\n",
                        StandardOpenOption.CREATE_NEW);
            } catch (IOException error) {
                LoggerFactory.getLogger(DojoCapture.class).error("Could not write capture metadata", error);
            }
        });
    }
}

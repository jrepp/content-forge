package forge.sevenkettles;

import java.io.IOException;
import java.io.InputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import net.fabricmc.fabric.api.networking.v1.PacketByteBufs;
import net.fabricmc.fabric.api.networking.v1.ServerPlayConnectionEvents;
import net.fabricmc.fabric.api.networking.v1.ServerPlayNetworking;
import net.minecraft.resources.ResourceLocation;

final class DojoProtocol {
    static final ResourceLocation HELLO = SevenKettles.id("dojo_hello");
    static final int VERSION = 1;

    static void register() {
        final byte[] message = manifestProof();
        ServerPlayConnectionEvents.JOIN.register((handler, sender, server) ->
                ServerPlayNetworking.send(handler.player, HELLO, PacketByteBufs.create().writeBytes(message)));
    }

    static byte[] manifestProof() {
        try (InputStream source = DojoProtocol.class.getResourceAsStream("/seven-kettles-provenance.json")) {
            if (source == null) throw new IllegalStateException("Missing Seven Kettles asset provenance");
            byte[] manifest = source.readNBytes(65537);
            if (manifest.length > 65536) throw new IllegalStateException("Seven Kettles asset provenance is too large");
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(manifest);
            byte[] proof = new byte[digest.length + 7];
            proof[0] = VERSION;
            byte[] metadata = CourtWitch.trackedFields();
            System.arraycopy(metadata, 0, proof, 1, metadata.length);
            System.arraycopy(digest, 0, proof, 7, digest.length);
            return proof;
        } catch (IOException | NoSuchAlgorithmException error) {
            throw new IllegalStateException("Could not fingerprint Seven Kettles content", error);
        }
    }
}

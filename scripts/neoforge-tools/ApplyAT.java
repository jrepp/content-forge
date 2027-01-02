import net.neoforged.accesstransformer.AccessTransformerEngineImpl;
import org.objectweb.asm.ClassReader;
import org.objectweb.asm.ClassWriter;
import org.objectweb.asm.Type;
import org.objectweb.asm.tree.ClassNode;
import java.nio.file.*;
import java.util.*;
import java.io.FileOutputStream;
import java.util.jar.*;

/** Applies a NeoForge access-transformer list to the mapped runtime jar,
 *  producing the compile-time jar that the userdev pipeline would recompile. */
public class ApplyAT {
    public static void main(String[] args) throws Exception {
        var engine = new AccessTransformerEngineImpl();
        engine.loadATFromPath(Path.of(args[1]));
        Set<Type> targets = engine.getTargets();
        try (var in = new JarFile(args[0]); var out = new JarOutputStream(new FileOutputStream(args[2]))) {
            for (var e : Collections.list(in.entries())) {
                if (e.isDirectory()) { out.putNextEntry(new JarEntry(e.getName())); continue; }
                byte[] data = in.getInputStream(e).readAllBytes();
                if (e.getName().endsWith(".class")) {
                    String internal = e.getName().substring(0, e.getName().length() - 6);
                    Type t = Type.getObjectType(internal);
                    if (targets.contains(t)) {
                        ClassNode node = new ClassNode();
                        new ClassReader(data).accept(node, 0);
                        if (engine.transform(node, t)) {
                            ClassWriter writer = new ClassWriter(0);
                            node.accept(writer);
                            data = writer.toByteArray();
                            System.out.println("transformed " + e.getName());
                        }
                    }
                }
                out.putNextEntry(new JarEntry(e.getName()));
                out.write(data);
            }
        }
    }
}

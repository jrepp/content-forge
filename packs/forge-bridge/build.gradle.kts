plugins { id("fabric-loom") version "1.17.17" }

group = "forge.bridge"
version = "0.1.0"
repositories { mavenCentral(); maven("https://maven.fabricmc.net/") }

val gametest by sourceSets.creating {
    compileClasspath += sourceSets.main.get().compileClasspath + sourceSets.main.get().output
    runtimeClasspath += sourceSets.main.get().runtimeClasspath + sourceSets.main.get().output
}

loom {
    runs {
        // Starts a server without a window, runs the bridge tests in an empty world and exits.
        create("gametest") {
            server()
            name("Bridge tests")
            source(gametest)
            vmArg("-Dfabric-api.gametest")
            vmArg("-Dfabric-api.gametest.report-file=${layout.buildDirectory.get()}/gametest.xml")
            runDir("build/gametest")
        }
        // A server to try the mod on. Its folder has server.properties and config/forge_bridge.json.
        create("window") {
            server()
            name("Server")
            runDir("build/window")
        }
    }
}

dependencies {
    testImplementation("org.junit.jupiter:junit-jupiter:5.14.4")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher:1.14.4")
    minecraft("com.mojang:minecraft:1.20.4")
    mappings(loom.officialMojangMappings())
    modImplementation("net.fabricmc:fabric-loader:0.15.11")
    modImplementation("net.fabricmc.fabric-api:fabric-api:0.97.3+1.20.4")
}
tasks.withType<JavaCompile>().configureEach { options.release.set(17) }

tasks.test { useJUnitPlatform() }

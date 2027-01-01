plugins { id("fabric-loom") version "1.17.17" }

group = "forge.utilities"
version = "0.1.0"
repositories { mavenCentral(); maven("https://maven.fabricmc.net/") }

val gametest by sourceSets.creating {
    compileClasspath += sourceSets.main.get().compileClasspath + sourceSets.main.get().output
    runtimeClasspath += sourceSets.main.get().runtimeClasspath + sourceSets.main.get().output
}

loom {
    runs {
        // Starts a server without a window, runs the machine tests in an empty world and exits.
        create("gametest") {
            server()
            name("Machine tests")
            source(gametest)
            vmArg("-Dfabric-api.gametest")
            vmArg("-Dfabric-api.gametest.report-file=${layout.buildDirectory.get()}/gametest.xml")
            runDir("build/gametest")
        }
    }
}

dependencies {
    minecraft("com.mojang:minecraft:1.20.4")
    mappings(loom.officialMojangMappings())
    modImplementation("net.fabricmc:fabric-loader:0.15.11")
    modImplementation("net.fabricmc.fabric-api:fabric-api:0.97.3+1.20.4")
}
tasks.withType<JavaCompile>().configureEach { options.release.set(17) }

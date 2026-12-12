plugins { id("fabric-loom") version "1.17.17" }

group = "forge.veilstone"
version = "0.1.0"
repositories { mavenCentral(); maven("https://maven.fabricmc.net/") }

dependencies {
    minecraft("com.mojang:minecraft:1.20.4")
    mappings("net.fabricmc:yarn:1.20.4+build.3:v2")
    modImplementation("net.fabricmc:fabric-loader:0.15.11")
    modImplementation("net.fabricmc.fabric-api:fabric-api:0.97.3+1.20.4")
}
tasks.withType<JavaCompile>().configureEach { options.release.set(17) }

loom {
    runs {
        create("gametest") {
            server()
            vmArg("-Dfabric-api.gametest")
            runDir("build/gametest")
        }
    }
}

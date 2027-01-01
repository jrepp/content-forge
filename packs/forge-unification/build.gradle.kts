plugins { id("fabric-loom") version "1.17.17" }

group = "forge.unification"
version = "0.1.0"
repositories {
    mavenCentral()
    maven("https://maven.fabricmc.net/")
    maven("https://maven.neoforged.net/releases/") {
        content { includeModule("net.neoforged", "bus") }
    }
}

val gametest by sourceSets.creating {
    compileClasspath += sourceSets.main.get().compileClasspath + sourceSets.main.get().output
    runtimeClasspath += sourceSets.main.get().runtimeClasspath + sourceSets.main.get().output
}

loom {
    runs {
        // Starts a server without a window, runs the quest tests in an empty world and exits.
        create("gametest") {
            server()
            name("Quest tests")
            source(gametest)
            vmArg("-Dfabric-api.gametest")
            vmArg("-Dfabric-api.gametest.report-file=${layout.buildDirectory.get()}/gametest.xml")
            runDir("build/gametest")
        }
    }
}

dependencies {
    // Fabric already supplies ASM and Log4j. Keep the event library as a separate nested JAR.
    for (library in listOf("net.neoforged:bus:7.2.0", "net.jodah:typetools:0.6.3")) {
        implementation(library) { isTransitive = false }
        include(library)
    }
    testImplementation("org.junit.jupiter:junit-jupiter:5.14.4")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher:1.14.4")
    minecraft("com.mojang:minecraft:1.20.4")
    mappings(loom.officialMojangMappings())
    modImplementation("net.fabricmc:fabric-loader:0.15.11")
    modImplementation("net.fabricmc.fabric-api:fabric-api:0.97.3+1.20.4")
}
tasks.withType<JavaCompile>().configureEach { options.release.set(17) }

tasks.test { useJUnitPlatform() }

// Run the bundled vanilla data fixer on an isolated clone, outside the game loop.
tasks.register<JavaExec>("upgradeRecovery") {
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass.set("forge.unification.RecoveryUpgrade")
    maxHeapSize = "5g"
    workingDir = layout.buildDirectory.get().asFile
}

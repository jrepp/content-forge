plugins { id("fabric-loom") version "1.17.17" }

group = "forge.logistics"
version = "0.1.0"
repositories { mavenCentral(); maven("https://maven.fabricmc.net/") }

val gametest by sourceSets.creating {
    compileClasspath += sourceSets.main.get().compileClasspath + sourceSets.main.get().output
    runtimeClasspath += sourceSets.main.get().runtimeClasspath + sourceSets.main.get().output
}

loom {
    runs {
        create("gametest") {
            server()
            name("Logistics functional corner tests")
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
    // Only the test launch needs the neighboring mod.
    if (gradle.startParameter.taskNames.any { it.substringAfterLast(':') == "runGametest" }) {
        val machineryJar = file("../forge-machinery/build/libs/forge-machinery-0.1.0.jar")
        require(machineryJar.isFile) { "Build forge-machinery with remapJar before running the functional corners" }
        modRuntimeOnly(files(machineryJar))
    }
    modImplementation("net.fabricmc:fabric-loader:0.15.11")
    modImplementation("net.fabricmc.fabric-api:fabric-api:0.97.3+1.20.4")
}
tasks.withType<JavaCompile>().configureEach { options.release.set(17) }

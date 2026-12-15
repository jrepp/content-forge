plugins { id("fabric-loom") version "1.17.17" }

group = "forge.sevenkettles"
version = "0.1.0"
repositories { mavenCentral(); maven("https://maven.fabricmc.net/") }

dependencies {
    testImplementation(platform("org.junit:junit-bom:5.14.4"))
    testImplementation("org.junit.jupiter:junit-jupiter")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
    minecraft("com.mojang:minecraft:1.20.4")
    mappings("net.fabricmc:yarn:1.20.4+build.3:v2")
    modImplementation("net.fabricmc:fabric-loader:0.15.11")
    modImplementation("net.fabricmc.fabric-api:fabric-api:0.97.3+1.20.4")
    modImplementation(files(providers.gradleProperty("sevenKettlesGeckoJar").get()))
    providers.gradleProperty("sevenKettlesMclibJar").orNull?.let { runtimeOnly(files(it)) }
    providers.gradleProperty("lanternRoadJar").orNull?.let { modRuntimeOnly(files(it)) }
    providers.gradleProperty("sevenKettlesIrisLibraries").orNull?.let { runtimeOnly(files(it.split(File.pathSeparator))) }
    for (mod in listOf("Iris", "Sodium")) {
        providers.gradleProperty("sevenKettles${mod}Jar").orNull?.let { modRuntimeOnly(files(it)) }
    }
}

tasks.test { useJUnitPlatform() }

tasks.withType<JavaCompile>().configureEach { options.release.set(17) }

loom {
    runs {
        named("client") {
            runDir(providers.gradleProperty("sevenKettlesClientDir").orElse("run/client").get())
            programArgs("--username", "KettleTester", "--width", "960", "--height", "540")
            property("seven_kettles.capture", "true")
            providers.gradleProperty("sevenKettlesAddress").orNull?.let { property("seven_kettles.address", it) }
        }
        named("server") {
            runDir(providers.gradleProperty("sevenKettlesServerDir").orElse("run/server").get())
            programArgs("nogui")
            property("seven_kettles.lab", "true")
        }
    }
}

for (task in listOf("runClient", "runServer")) {
    tasks.named<JavaExec>(task) {
        providers.gradleProperty("sevenKettlesGameJava").orNull?.let { setExecutable(it) }
    }
}

loom {
    runs {
        create("cabinTest") {
            server()
            vmArg("-Dfabric-api.gametest")
            runDir("build/cabin-test")
        }
    }
}

dependencies {
    implementation(project(path = ":kit-platform", configuration = "namedElements"))
    include(project(":kit-platform"))
}

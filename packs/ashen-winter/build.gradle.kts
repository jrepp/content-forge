plugins {
    id("fabric-loom") version "1.17.17"
}

group = "forge.ashenwinter"
version = "0.1.0"

repositories {
    mavenCentral()
    maven("https://maven.fabricmc.net/")
}

dependencies {
    minecraft("com.mojang:minecraft:1.20.4")
    mappings("net.fabricmc:yarn:1.20.4+build.3:v2")
    modImplementation("net.fabricmc:fabric-loader:0.15.11")
    modImplementation("net.fabricmc.fabric-api:fabric-api:0.97.3+1.20.4")
    modImplementation(files(providers.gradleProperty("geckoJar").get()))
    runtimeOnly(files(providers.gradleProperty("mclibJar").get()))
}

tasks.withType<JavaCompile>().configureEach {
    options.release.set(17)
}

// Isolated local preview. The distributable mod has no shader dependencies.
providers.gradleProperty("winterPreview").orNull?.let { address ->
    val deps = file(providers.gradleProperty("winterDependencies").get())
    dependencies {
        modRuntimeOnly(files(deps.resolve("iris-1.7.2+mc1.20.4.jar"),
            deps.resolve("sodium-fabric-0.5.8+mc1.20.4.jar")))
        runtimeOnly(files(deps.resolve("antlr4-runtime-4.13.1.jar"),
            deps.resolve("glsl-transformer-2.0.1.jar"), deps.resolve("jcpp-1.4.14.jar")))
    }
    loom {
        runs.named("client") {
            runDir("../../work/ashen-winter-creative/client")
            programArgs("--username", "WinterGuest", "--width", "1440", "--height", "900",
                "--quickPlayMultiplayer", address)
        }
    }
}

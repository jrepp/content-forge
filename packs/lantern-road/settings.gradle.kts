pluginManagement {
    repositories {
        gradlePluginPortal()
        mavenCentral()
        maven("https://maven.fabricmc.net/")
    }
}
rootProject.name = "lantern-road"
include(":kit-platform")
project(":kit-platform").projectDir = file("../../platform/kit")

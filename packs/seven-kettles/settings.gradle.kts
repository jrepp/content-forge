pluginManagement {
    repositories {
        gradlePluginPortal()
        mavenCentral()
        maven("https://maven.fabricmc.net/")
    }
}
rootProject.name = "seven-kettles-dojo"
include(":kit-platform")
project(":kit-platform").projectDir = file("../../platform/kit")

import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

// Release signing comes from environment variables (CI secrets) or ~/.gradle/gradle.properties,
// never from this repo. Without all four values the release build stays unsigned, so CI and
// contributors can still build and check it; only the owner's machine or CI can sign.
fun releaseSigningValue(name: String): String? =
    providers.environmentVariable(name).orElse(providers.gradleProperty(name)).orNull
        ?.takeIf { it.isNotBlank() }

val releaseStoreFile = releaseSigningValue("POPOUT_UPLOAD_STORE_FILE")
val releaseStorePassword = releaseSigningValue("POPOUT_UPLOAD_STORE_PASSWORD")
val releaseKeyAlias = releaseSigningValue("POPOUT_UPLOAD_KEY_ALIAS")
val releaseKeyPassword = releaseSigningValue("POPOUT_UPLOAD_KEY_PASSWORD")
val hasReleaseSigning = listOf(releaseStoreFile, releaseStorePassword, releaseKeyAlias, releaseKeyPassword)
    .all { it != null }

android {
    namespace = "io.github.adnanbkz.popout"
    compileSdk = 36

    defaultConfig {
        applicationId = "io.github.adnanbkz.popout"
        minSdk = 26
        targetSdk = 36
        versionCode = 4
        versionName = "0.4.1"

        vectorDrawables {
            useSupportLibrary = true
        }

        // "Cut the network too" needs Android's VPN; the Play build goes without it (see below).
        buildConfigField("boolean", "NETWORK_BLOCK", "true")
    }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                val keystore = file(releaseStoreFile!!)
                if (!keystore.isFile) {
                    throw GradleException("POPOUT_UPLOAD_STORE_FILE points to a missing file: $keystore")
                }
                storeFile = keystore
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            // Signed with the upload key when it is configured (see the top of this file).
            if (hasReleaseSigning) signingConfig = signingConfigs.getByName("release")
        }
        // The release for Google Play, without the network block: Play only accepts apps that use
        // Android's VPN for the purposes of its list, and holding somebody to a task isn't there.
        // src/play/AndroidManifest.xml takes the service out, and NETWORK_BLOCK the rest.
        create("play") {
            initWith(getByName("release"))
            matchingFallbacks += "release"
            buildConfigField("boolean", "NETWORK_BLOCK", "false")
        }
        debug {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    testOptions {
        unitTests {
            isReturnDefaultValues = true
            // Robolectric UI tests need the app's resources and manifest.
            isIncludeAndroidResources = true
        }
    }

    lint {
        abortOnError = true
        warningsAsErrors = false
        checkReleaseBuilds = false
        // Version-bump hints only; OldTargetApi stays on so a stale targetSdk fails loudly.
        disable += setOf(
            "GradleDependency",
            "NewerVersionAvailable",
            "AndroidGradlePluginVersion"
        )
        // A colour status-bar icon renders as a blob, and a missing themed icon looks broken on
        // Android 13+; fail the build instead of leaving a warning nobody reads.
        error += setOf("IconColors", "MonochromeLauncherIcon")
    }

    // Every install keeps all five languages: the app (and Android 13+'s per-app setting) can switch
    // to a language that isn't the phone's, and the translated strings are only a few kilobytes.
    bundle {
        language {
            enableSplit = false
        }
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_21)
    }
}

// The pets, the places, the icons, what the pets say and the font's licence are shared with the
// Windows app and live once in the repository. This copies them into the app while it is built.
abstract class SharedAssets : DefaultTask() {
    @get:InputDirectory
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val atlas: DirectoryProperty

    @get:InputDirectory
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val voices: DirectoryProperty

    @get:InputFile
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val fontLicence: RegularFileProperty

    @get:InputFile
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val libraryLicence: RegularFileProperty

    @get:OutputDirectory
    abstract val into: DirectoryProperty

    @get:Inject
    abstract val files: FileSystemOperations

    @TaskAction
    fun copy() {
        files.sync {
            into(this@SharedAssets.into)
            from(atlas) { into("pets") }
            from(voices) { into("voices"); include("*.json") }
            from(fontLicence) { into("licences"); rename { "jersey.txt" } }
            from(libraryLicence) { into("licences"); rename { "apache.txt" } }
        }
    }
}

val repository = rootProject.layout.projectDirectory.dir("..")
val sharedAssets = tasks.register<SharedAssets>("sharedAssets") {
    atlas.set(repository.dir("pets/atlas"))
    voices.set(repository.dir("pets/voices"))
    fontLicence.set(repository.file("design/fonts/OFL.txt"))
    // AndroidX, Compose, Kotlin and its coroutines: the same licence for all of them.
    libraryLicence.set(repository.file("desktop/packaging/license-texts/Apache-2.0.txt"))
}

androidComponents {
    onVariants { variant ->
        variant.sources.assets?.addGeneratedSourceDirectory(sharedAssets, SharedAssets::into)
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.service)
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.ui)
    implementation(libs.androidx.ui.graphics)
    implementation(libs.androidx.ui.tooling.preview)
    implementation(libs.androidx.foundation)
    implementation(libs.kotlinx.coroutines.android)

    debugImplementation(libs.androidx.ui.tooling)

    testImplementation(libs.junit)
    testImplementation(libs.org.json)
    // Compose UI tests run on the JVM through Robolectric (no emulator needed, also in CI).
    testImplementation(platform(libs.androidx.compose.bom))
    testImplementation(libs.androidx.ui.test.junit4)
    testImplementation(libs.robolectric)
    debugImplementation(libs.androidx.ui.test.manifest)
}

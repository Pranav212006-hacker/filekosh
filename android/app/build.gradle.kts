plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The release key (upload.jks) is written by the GitHub build from the SIGNING_KEY secret.
// Without it the APK is signed with a temporary debug key, which still installs fine.
val releaseKey = file("upload.jks")

android {
    namespace = "io.github.pranav212006hacker.filekosh"
    compileSdk = 35

    defaultConfig {
        applicationId = "io.github.pranav212006hacker.filekosh"
        minSdk = 29
        targetSdk = 35
        versionCode = (System.getenv("VERSION_CODE") ?: "1").toInt()
        versionName = System.getenv("VERSION_NAME") ?: "1.0"
    }

    signingConfigs {
        create("release") {
            if (releaseKey.exists()) {
                storeFile = releaseKey
                storePassword = System.getenv("SIGNING_PASSWORD")
                keyAlias = System.getenv("SIGNING_ALIAS") ?: "scamshield"
                keyPassword = System.getenv("SIGNING_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName(if (releaseKey.exists()) "release" else "debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }

    androidResources {
        // Already-compressed files load faster when stored as-is.
        noCompress += listOf("wasm", "gz", "woff2", "png", "jpg")
    }
}

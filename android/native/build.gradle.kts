plugins {
    id("com.android.application")
}

android {
    namespace = "mg.cuabe.gestionbus.nativeapp"
    compileSdk = 34

    defaultConfig {
        applicationId = "mg.cuabe.gestionbus.nativeapp"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "1.0"
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

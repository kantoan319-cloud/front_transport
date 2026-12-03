plugins {
    id("com.android.application")
}

android {
    namespace = "mg.cuabe.gestionbus"
    compileSdk = 34

    defaultConfig {
        applicationId = "mg.cuabe.gestionbus"
        minSdk = 24
        targetSdk = 34
        versionCode = 4
        versionName = "2.1"
        buildConfigField("String", "START_URL", "\"https://front-transport-chi.vercel.app/?app=1#/\"")
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

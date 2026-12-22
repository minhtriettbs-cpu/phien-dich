plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val buildNumber = (System.getenv("VERSION_CODE") ?: "1").toInt()

android {
    namespace = "vn.bee.scanner"
    compileSdk = 35

    defaultConfig {
        applicationId = "vn.bee.scanner"
        minSdk = 26
        targetSdk = 34
        versionCode = buildNumber
        versionName = "1.0.$buildNumber"
    }

    signingConfigs {
        create("release") {
            // Khoá ký được tạo và giữ trong bộ nhớ đệm của GitHub Actions, không nằm trong kho mã.
            storeFile = file(System.getenv("KEYSTORE_PATH") ?: "release.jks")
            storePassword = System.getenv("KEYSTORE_PASS") ?: ""
            keyAlias = "bee"
            keyPassword = System.getenv("KEYSTORE_PASS") ?: ""
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    packaging {
        resources {
            excludes += setOf(
                "META-INF/DEPENDENCIES", "META-INF/LICENSE*", "META-INF/NOTICE*", "META-INF/*.md",
                "META-INF/INDEX.LIST", "META-INF/versions/9/OSGI-INF/MANIFEST.MF", "META-INF/versions/*/module-info.class", "module-info.class"
            )
        }
    }
}

dependencies {
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("com.google.android.gms:play-services-mlkit-document-scanner:16.0.0-beta1")
    // Đọc chữ ngay trong máy (miễn phí, không cần mạng sau lần tải đầu)
    implementation("com.google.android.gms:play-services-mlkit-text-recognition:19.0.0")
    // Thư viện chính thức của Anthropic để gọi Claude bằng khoá của người dùng
    implementation("com.anthropic:anthropic-java:3.26.0")
}

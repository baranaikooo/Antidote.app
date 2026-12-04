const {
  withAppBuildGradle,
  withGradleProperties,
  withProjectBuildGradle,
} = require("expo/config-plugins");

const WINDOWS_SHORT_CXX_SUBPROJECTS = `
// Windows MAX_PATH workaround for deep C++/CMake object paths (no-op on Linux/macOS)
if (System.getProperty("os.name").toLowerCase().contains("windows")) {
  subprojects { sub ->
    sub.plugins.withId("com.android.library") {
      def ext = sub.extensions.findByName("android")
      if (ext != null && ext.externalNativeBuild?.cmake != null) {
        def safeName = sub.name.replaceAll("[^A-Za-z0-9._-]", "_")
        ext.externalNativeBuild.cmake.buildStagingDirectory = new File("C:/cxx/" + safeName)
        ext.defaultConfig.externalNativeBuild.cmake.arguments("-DCMAKE_OBJECT_PATH_MAX=250")
      }
    }
  }
}
`;

const WINDOWS_SHORT_CXX_APP = `    if (System.getProperty("os.name").toLowerCase().contains("windows")) {
        externalNativeBuild {
            cmake {
                buildStagingDirectory = file("C:/cxx/app")
            }
        }
        defaultConfig {
            externalNativeBuild {
                cmake {
                    arguments "-DCMAKE_OBJECT_PATH_MAX=250"
                }
            }
        }
    }`;

/**
 * Limits Android ABIs, Gradle JVM heap, and parallel workers to prevent OOM kills on 15GB CI builders,
 * and keeps CMake staging/object paths short on Windows.
 */
module.exports = function withAndroidBuildOpts(config) {
  config = withGradleProperties(config, (cfg) => {
    const profile = process.env.EAS_BUILD_PROFILE;
    const archs =
      profile === "development" || profile === "preview"
        ? "arm64-v8a"
        : "armeabi-v7a,arm64-v8a";

    const upsert = (key, value) => {
      const existing = cfg.modResults.find(
        (item) => item.type === "property" && item.key === key,
      );
      if (existing) {
        existing.value = value;
      } else {
        cfg.modResults.push({ type: "property", key, value });
      }
    };

    upsert("reactNativeArchitectures", archs);
    upsert("org.gradle.jvmargs", "-Xmx2048m -XX:MaxMetaspaceSize=512m");
    upsert("org.gradle.parallel", "false");
    upsert("org.gradle.workers.max", "1");
    return cfg;
  });

  config = withProjectBuildGradle(config, (cfg) => {
    const marker = "// Windows MAX_PATH workaround";
    const idx = cfg.modResults.contents.indexOf(marker);
    const base =
      idx >= 0 ? cfg.modResults.contents.slice(0, idx).trimEnd() : cfg.modResults.contents.trimEnd();
    cfg.modResults.contents = `${base}\n${WINDOWS_SHORT_CXX_SUBPROJECTS}`;
    return cfg;
  });

  config = withAppBuildGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes("CMAKE_OBJECT_PATH_MAX")) {
      const marker = '    if (System.getProperty("os.name").toLowerCase().contains("windows")) {';
      const cleaned = cfg.modResults.contents.includes(marker)
        ? cfg.modResults.contents.replace(
            /\s*if \(System\.getProperty\("os\.name"\)\.toLowerCase\(\)\.contains\("windows"\)\) \{[\s\S]*?\n    \}/,
            "",
          )
        : cfg.modResults.contents;
      cfg.modResults.contents = cleaned.replace("android {", `android {\n${WINDOWS_SHORT_CXX_APP}`);
    }
    return cfg;
  });

  return config;
};

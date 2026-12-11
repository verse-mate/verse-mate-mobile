package expo.modules.systembars

import android.os.Build
import android.view.WindowInsetsController
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class SystemBarsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SystemBars")

    AsyncFunction("setNavigationBarButtonStyle") { style: String ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return@AsyncFunction
      val controller = appContext.currentActivity?.window?.insetsController ?: return@AsyncFunction
      val lightNavigationBars = WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
      controller.setSystemBarsAppearance(if (style == "dark") lightNavigationBars else 0, lightNavigationBars)
    }.runOnQueue(Queues.MAIN)
  }
}

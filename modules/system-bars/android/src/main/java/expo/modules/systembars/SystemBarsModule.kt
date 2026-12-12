package expo.modules.systembars

import android.os.Build
import android.view.Window
import android.view.WindowInsetsController
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.interfaces.ExtraWindowEventListener
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Collections
import java.util.WeakHashMap

private const val LIGHT_NAVIGATION_BARS = WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS

private fun Window.setLightNavigationBars(light: Boolean) {
  if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return
  decorView.windowInsetsController?.setSystemBarsAppearance(
    if (light) LIGHT_NAVIGATION_BARS else 0,
    LIGHT_NAVIGATION_BARS
  )
}

class SystemBarsModule : Module(), ExtraWindowEventListener {
  private val reactContext get() = appContext.reactContext as? ReactApplicationContext
  private val extraWindows = Collections.newSetFromMap<Window>(WeakHashMap())

  override fun definition() = ModuleDefinition {
    Name("SystemBars")

    OnCreate {
      reactContext?.addExtraWindowEventListener(this@SystemBarsModule)
    }

    OnDestroy {
      reactContext?.removeExtraWindowEventListener(this@SystemBarsModule)
    }

    AsyncFunction("setNavigationBarButtonStyle") { style: String ->
      val light = style == "dark"
      appContext.currentActivity?.window?.setLightNavigationBars(light)
      extraWindows.forEach { it.setLightNavigationBars(light) }
    }.runOnQueue(Queues.MAIN)
  }

  override fun onExtraWindowCreate(window: Window) {
    extraWindows.add(window)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return
    val activityAppearance = appContext.currentActivity?.window?.decorView?.windowInsetsController?.systemBarsAppearance ?: return
    window.setLightNavigationBars(activityAppearance and LIGHT_NAVIGATION_BARS != 0)
  }

  override fun onExtraWindowDestroy(window: Window) {
    extraWindows.remove(window)
  }
}

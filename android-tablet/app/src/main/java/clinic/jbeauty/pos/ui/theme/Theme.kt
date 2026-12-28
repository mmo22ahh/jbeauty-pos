package clinic.jbeauty.pos.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

object JBeautyColors {
    val Plum = Color(0xFF4A182B)
    val PlumDark = Color(0xFF33101D)
    val BurgundyStart = Color(0xFF7D1234)
    val BurgundyEnd = Color(0xFF9E2148)
    val Peony = Color(0xFFF4C9D6)
    val PeonySoft = Color(0xFFFDF2F6)
    val PeonyMuted = Color(0xFFF7DCE5)

    val BackgroundTop = Color(0xFFFDF7F9)
    val BackgroundBottom = Color(0xFFF9EEF2)
    val Background = Color(0xFFFDF6F8)
    val Surface = Color(0xFFFFFFFF)
    val SurfaceSoft = Color(0xFFFCF6F8)
    val Border = Color(0xFFF0DFE6)
    val BorderStrong = Color(0xFFE3C8D3)

    val TextPrimary = Color(0xFF28121B)
    val TextSecondary = Color(0xFF7E626D)
    val TextMuted = Color(0xFF9A7F8A)

    val WarmGoldSoft = Color(0xFFFDF4EB)
    val WarmGoldText = Color(0xFF92400E)

    val Emerald = Color(0xFF166534)
    val EmeraldSoft = Color(0xFFECFDF3)
    val EmeraldBorder = Color(0xFFBBF7D0)

    val Rose = Color(0xFFBE123C)
    val RoseSoft = Color(0xFFFFF1F3)
    val RoseBorder = Color(0xFFFECDD3)

    val Amber = Color(0xFFB45309)
    val AmberSoft = Color(0xFFFFFBEB)
}

private val LightColorScheme = lightColorScheme(
    primary = JBeautyColors.Plum,
    onPrimary = Color.White,
    primaryContainer = JBeautyColors.Peony,
    onPrimaryContainer = JBeautyColors.Plum,
    secondary = JBeautyColors.Peony,
    onSecondary = JBeautyColors.Plum,
    secondaryContainer = JBeautyColors.PeonySoft,
    onSecondaryContainer = JBeautyColors.Plum,
    background = JBeautyColors.Background,
    onBackground = JBeautyColors.TextPrimary,
    surface = JBeautyColors.Surface,
    onSurface = JBeautyColors.TextPrimary,
    surfaceVariant = JBeautyColors.SurfaceSoft,
    onSurfaceVariant = JBeautyColors.TextSecondary,
    outline = JBeautyColors.Border,
    outlineVariant = JBeautyColors.Border,
    error = JBeautyColors.Rose,
    onError = Color.White,
)

private val JBeautyTypography = Typography(
    headlineMedium = TextStyle(
        fontSize = 18.5.sp,
        fontWeight = FontWeight.ExtraBold,
        lineHeight = 24.sp,
    ),
    titleLarge = TextStyle(
        fontSize = 16.sp,
        fontWeight = FontWeight.Bold,
        lineHeight = 22.sp,
    ),
    titleMedium = TextStyle(
        fontSize = 14.sp,
        fontWeight = FontWeight.Bold,
        lineHeight = 19.sp,
    ),
    bodyLarge = TextStyle(
        fontSize = 13.sp,
        fontWeight = FontWeight.Normal,
        lineHeight = 18.sp,
    ),
    bodyMedium = TextStyle(
        fontSize = 12.sp,
        fontWeight = FontWeight.Normal,
        lineHeight = 17.sp,
    ),
    labelLarge = TextStyle(
        fontSize = 12.5.sp,
        fontWeight = FontWeight.Bold,
        lineHeight = 17.sp,
    ),
    labelMedium = TextStyle(
        fontSize = 11.sp,
        fontWeight = FontWeight.SemiBold,
        lineHeight = 14.sp,
    ),
)

@Composable
fun JBeautyTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = LightColorScheme,
        typography = JBeautyTypography,
        content = content,
    )
}

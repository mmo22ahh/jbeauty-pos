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
    val Peony = Color(0xFFF4C9D6)
    val PeonySoft = Color(0xFFFDF3F6)
    val PeonyMuted = Color(0xFFF7E4EA)

    val Background = Color(0xFFF7F4F5)
    val Surface = Color(0xFFFFFFFF)
    val SurfaceSoft = Color(0xFFFAF7F8)
    val Border = Color(0xFFEBE1E4)
    val BorderStrong = Color(0xFFDDC9D0)

    val TextPrimary = Color(0xFF1E1418)
    val TextSecondary = Color(0xFF6F5B63)
    val TextMuted = Color(0xFF948088)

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
        fontSize = 24.sp,
        fontWeight = FontWeight.ExtraBold,
        lineHeight = 32.sp,
    ),
    titleLarge = TextStyle(
        fontSize = 20.sp,
        fontWeight = FontWeight.Bold,
        lineHeight = 28.sp,
    ),
    titleMedium = TextStyle(
        fontSize = 16.sp,
        fontWeight = FontWeight.Bold,
        lineHeight = 23.sp,
    ),
    bodyLarge = TextStyle(
        fontSize = 15.sp,
        fontWeight = FontWeight.Normal,
        lineHeight = 22.sp,
    ),
    bodyMedium = TextStyle(
        fontSize = 14.sp,
        fontWeight = FontWeight.Normal,
        lineHeight = 20.sp,
    ),
    labelLarge = TextStyle(
        fontSize = 14.sp,
        fontWeight = FontWeight.Bold,
        lineHeight = 20.sp,
    ),
    labelMedium = TextStyle(
        fontSize = 12.sp,
        fontWeight = FontWeight.SemiBold,
        lineHeight = 16.sp,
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

package com.aivoicestudio.data

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import kotlinx.coroutines.flow.Flow

@Entity(tableName = "audio_projects")
data class AudioProjectEntity(
    @PrimaryKey val id: String,
    val title: String,
    val type: String,
    val language: String,
    val voiceId: String?,
    val modelId: String?,
    val scriptText: String,
    val durationSeconds: Double,
    val sampleRate: Int,
    val fileUri: String,
    val isFavorite: Boolean = false,
    val voiceSettingsJson: String? = null,
    val transcriptJson: String? = null,
    val subtitlesJson: String? = null,
    val createdAt: Long,
    val updatedAt: Long,
)

@Entity(tableName = "model_status")
data class ModelStatusEntity(
    @PrimaryKey val modelId: String,
    val state: String,
    val downloadedBytes: Long,
    val totalBytes: Long,
    val verifiedSha256: Boolean,
    val localDirPath: String,
    val updatedAt: Long,
)

@Dao
interface ProjectDao {
    @Query("SELECT * FROM audio_projects ORDER BY updatedAt DESC")
    fun observeProjects(): Flow<List<AudioProjectEntity>>

    @Query("UPDATE audio_projects SET isFavorite = :favorite, updatedAt = :updatedAt WHERE id = :id")
    suspend fun setFavorite(id: String, favorite: Boolean, updatedAt: Long = System.currentTimeMillis())

    @Query("UPDATE audio_projects SET title = :title, updatedAt = :updatedAt WHERE id = :id")
    suspend fun rename(id: String, title: String, updatedAt: Long = System.currentTimeMillis())

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(project: AudioProjectEntity)

    @Query("DELETE FROM audio_projects WHERE id = :id")
    suspend fun deleteById(id: String)
}

@Dao
interface ModelStatusDao {
    @Query("SELECT * FROM model_status")
    fun observeStatuses(): Flow<List<ModelStatusEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(status: ModelStatusEntity)

    @Query("DELETE FROM model_status WHERE modelId = :modelId")
    suspend fun delete(modelId: String)
}

@Database(
    entities = [AudioProjectEntity::class, ModelStatusEntity::class],
    version = 2,
    exportSchema = false,
)
abstract class StudioDatabase : RoomDatabase() {
    abstract fun projectDao(): ProjectDao
    abstract fun modelStatusDao(): ModelStatusDao

    companion object {
        @Volatile
        private var instance: StudioDatabase? = null

        private val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE audio_projects ADD COLUMN isFavorite INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE audio_projects ADD COLUMN voiceSettingsJson TEXT")
                db.execSQL("ALTER TABLE audio_projects ADD COLUMN transcriptJson TEXT")
                db.execSQL("ALTER TABLE audio_projects ADD COLUMN subtitlesJson TEXT")
            }
        }

        fun getInstance(context: Context): StudioDatabase =
            instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    StudioDatabase::class.java,
                    "ai_voice_studio.db",
                ).addMigrations(MIGRATION_1_2).build().also { instance = it }
            }
    }
}

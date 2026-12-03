class AddRideStatsToRoutes < ActiveRecord::Migration[8.1]
  def change
    add_column :routes, :ride_stats, :jsonb
  end
end
